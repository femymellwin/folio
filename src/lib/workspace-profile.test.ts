import {test} from "node:test";
import assert from "node:assert/strict";
import {defaultWorkspaceProfile,parseWorkspaceProfile,WORKSPACE_ROLES} from "./workspace-profile.ts";
import {roleMatches,roleOpenItems,roleReasons,roleMetrics} from "./role-focus.ts";
import {personalOpenItems} from "./personal-focus.ts";
import {sampleDashboard} from "./sample.ts";
import {executeWorkspace} from "./jira-workspace.ts";
import {sprintFocus,type AdoTransport} from "./ado.ts";
const now=new Date("2026-12-24T10:00:00Z"),data=sampleDashboard(now),base={...data.issues[0],id:"1",key:"TEST-1",statusCategory:"new" as const,status:"Todo",priority:"Low",labels:[],due:null,assignee:"Sam",storyPoints:3,estimateSeconds:null,updated:now.toISOString()};
test("workspace profiles accept the four roles and only supported bounded source contexts",()=>{
  const contexts=[{source:"jira",kind:"board",id:"42",name:"Delivery"},{source:"jira",kind:"sprint",id:"18",name:"Sprint 18"},{source:"github",org:"example-org",number:4,name:"Team project"},{source:"ado",org:"acme",project:"Delivery",team:"Platform",iteration:"uuid",name:"Sprint 2"}];
  for(const role of WORKSPACE_ROLES)for(const context of contexts)assert.deepEqual(parseWorkspaceProfile({role,wipLimit:6,context}),{role,wipLimit:6,context});
  assert.equal(parseWorkspaceProfile(null),null);
  for(const change of [{role:"admin"},{wipLimit:0},{wipLimit:101},{wipLimit:2.5},{context:{source:"github",org:"../private",number:4,name:"Bad"}},{context:{source:"jira",kind:"search",id:"42",name:"Bad"}},{context:{source:"jira",kind:"board",id:"42&all=1",name:"Bad"}},{context:{source:"ado",org:"acme",project:"x",team:"y",iteration:"x\nheader",name:"Bad"}}])assert.throws(()=>parseWorkspaceProfile({...defaultWorkspaceProfile(),...change}));
  assert.deepEqual(parseWorkspaceProfile({...defaultWorkspaceProfile(),token:"must-not-persist"}),defaultWorkspaceProfile());
});
test("roles prioritize flow, refinement and risk while excluding closed and archived items",()=>{
  const blocked={...base,id:"2",key:"TEST-2",labels:["blocked"]},stale={...base,id:"3",key:"TEST-3",statusCategory:"indeterminate" as const,updated:"2026-12-01T10:00:00Z"},unowned={...base,id:"4",key:"TEST-4",assignee:null,storyPoints:null};
  assert.deepEqual(roleMetrics["scrum-master"],["blocked","stale","active","all"]);
  assert.ok(roleMatches(stale,"stale",now));assert.ok(!roleMatches(base,"stale",now));
  assert.ok(roleMatches(unowned,"readiness",now));assert.ok(!roleMatches(base,"readiness",now));
  assert.ok(roleReasons(unowned,"product-owner",now).includes("No estimate returned"));
  assert.ok(!roleReasons(unowned,"contributor",now).includes("No owner"));
  const rows=roleOpenItems([base,blocked,stale,unowned,blocked,{...base,id:"5",key:"TEST-5",statusCategory:"done"},{...base,id:"6",key:"TEST-6",github:{owner:"acme",repo:"test",number:6,kind:"issue",fields:{Archived:"Yes"}}} as typeof base],"scrum-master",now);
  assert.equal(rows[0].key,"TEST-2");assert.equal(rows.length,4);
});
test("a role does not expand personal reads or count team library entries as personal work",()=>{
  const personal={...data,issues:[base],waiting:[],watching:[],library:[{...base,key:"TEAM-9"}],shipped:[]};
  for(const role of WORKSPACE_ROLES)assert.deepEqual(roleOpenItems(personalOpenItems(personal),role,now).map(item=>item.key),["TEST-1"]);
});
test("a Jira team dashboard requests a single open-only board page",async()=>{
  const paths:string[]=[];await executeWorkspace({action:"board",target:"42",cursor:"",jql:"resolution = Unresolved ORDER BY Rank ASC"},async path=>{paths.push(path);return path.includes("configuration")?{}:{issues:[],total:0,isLast:true};},"cloud");
  const pages=paths.filter(path=>path.includes("/issue?"));assert.equal(pages.length,1);const url=new URL(pages[0],"https://jira.example.test");assert.equal(url.searchParams.get("maxResults"),"50");assert.equal(url.searchParams.get("jql"),"resolution = Unresolved ORDER BY Rank ASC");
});
test("the ADO team dashboard reads at most 100 scoped items without capacity or previous-sprint history",async()=>{
  const calls:string[]=[];let count=0;
  const get:AdoTransport=async(path,options)=>{
    calls.push(path);
    if(path.includes("/workitems?"))return {workItemRelations:Array.from({length:150},(_,index)=>({target:{id:index+1}}))};
    if(path.includes("/iterations?"))return {value:[{id:"sprint",name:"Sprint",path:"Project\\Sprint",attributes:{timeFrame:"current"}}]};
    if(path.includes("workitemsbatch")){const ids=(options?.body as {ids:number[]}).ids;count+=ids.length;return {value:ids.map(id=>({id,fields:{"System.Title":"Item","System.TeamProject":"Project","System.State":id===1?"Closed":"New","System.WorkItemType":"Task"}}))};}
    if(path.includes("workitemtypes"))return {value:[{name:"Task",states:[{name:"New",category:"Proposed"},{name:"Closed",category:"Completed"}]}]};
    throw new Error("Unexpected request "+path);
  };
  const read=await sprintFocus(get,"acme","AC","Project","Team","sprint");assert.equal(count,100);assert.equal(read.total,150);assert.equal(read.complete,false);assert.equal(read.items.length,99);assert.ok(calls.every(path=>!path.includes("capacities")&&!path.includes("updates")&&!path.includes("teamdaysoff")));
});
