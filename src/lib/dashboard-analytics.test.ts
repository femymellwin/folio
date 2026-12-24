import {test} from "node:test";
import assert from "node:assert/strict";
import type {WorkItem} from "./types";
import {sampleDashboard} from "./sample.ts";
import {AGE_BANDS,analyticsDistribution,analyticsSignals,analyticsWorkload,dashboardAge,dashboardProjectId,defaultDashboardFilters,filterAnalyticsItems,latestUpdateProfile,sortAnalyticsItems} from "./dashboard-analytics.ts";
import {mapGitHubIssue} from "./github.ts";
const now=new Date("2026-12-24T12:00:00Z"),base:WorkItem={...sampleDashboard(now).issues[0],source:"jira",key:"TEST-1",id:"TEST-1",summary:"Fixture",assignee:"Ana",status:"New",statusCategory:"new",priority:"Medium",type:"Task",labels:[],description:"Acceptance criteria",due:null,created:"2026-12-20T12:00:00Z",updated:"2026-12-23T12:00:00Z",projectKey:"P",projectName:"Project",storyPoints:null,estimateSeconds:null,remainingSeconds:null};
const item=(key:string,patch:Partial<WorkItem>={}):WorkItem=>({...base,key,id:key,...patch});
test("all dashboard charts and the register receive the same deduplicated open selection",()=>{
  const blocked=item("TEST-2",{status:"Blocked",type:"Bug",priority:"High"}),done=item("TEST-3",{statusCategory:"done"}),archived=item("TEST-4",{source:"github",github:{owner:"acme",repo:"test",number:4,kind:"issue",fields:{Archived:"Yes"}}});
  const selected=filterAnalyticsItems([base,base,blocked,done,archived],defaultDashboardFilters(),now);assert.equal(selected.length,2);
  for(const dimension of ["flow","age","priority"] as const)assert.equal(analyticsDistribution(selected,dimension,now).reduce((sum,row)=>sum+row.value,0),selected.length);
  assert.equal(analyticsDistribution(selected,"flow",now).find(row=>row.id==="blocked")?.value,1);
  assert.deepEqual(filterAnalyticsItems(selected,{...defaultDashboardFilters(),type:"Bug",priority:"high",flow:"blocked",query:"acceptance"},now).map(row=>row.key),["TEST-2"]);
});
test("project identity and co-assigned ownership preserve distinct sources without inflating team totals",()=>{
  const shared=item("GH-1",{source:"github",assignee:"Ana, Bo",assignees:["Ana","Bo"],github:{owner:"acme",repo:"test",number:1,kind:"issue"}}),other={...shared,id:"2",key:"GH-2",github:{...shared.github!,owner:"another"}};
  assert.notEqual(dashboardProjectId(shared),dashboardProjectId(other));
  assert.deepEqual(analyticsWorkload([shared],"people").map(row=>[row.label,row.value]),[["Ana",1],["Bo",1]]);
  assert.equal(filterAnalyticsItems([shared,other],{...defaultDashboardFilters(),owner:"Bo"},now).length,2);
  assert.equal(filterAnalyticsItems([shared,other],{...defaultDashboardFilters(),project:dashboardProjectId(shared)},now).length,1);
});
test("age bands include exact boundaries and preserve unknown or future creation dates",()=>{
  const at=(days:number)=>item("AGE",{created:new Date(now.getTime()-days*86400000).toISOString()});
  assert.equal(dashboardAge(at(7.9),now),"week");assert.equal(dashboardAge(at(8),now),"fortnight");assert.equal(dashboardAge(at(15),now),"month");assert.equal(dashboardAge(at(31),now),"two-months");assert.equal(dashboardAge(at(61),now),"older");
  assert.equal(dashboardAge(item("BAD",{created:"unavailable"}),now),"unknown");assert.equal(dashboardAge(at(-1),now),"unknown");assert.equal(AGE_BANDS.length,6);
});
test("recent-update charts count each current ticket by its actual latest UTC update, without reconstructing history",()=>{
  const updated=item("UPDATE-1",{updated:"2026-12-24T01:00:00+04:00"}),old=item("OLD",{updated:"2026-01-01T00:00:00Z"}),bad=item("BAD",{updated:"unknown"});
  const read=latestUpdateProfile([updated,updated,old,bad],now);assert.equal(read.rows.length,14);assert.equal(read.observed,1);assert.equal(read.outside,2);assert.equal(read.rows.find(row=>row.day==="2026-12-23")?.value,1);assert.equal(read.rows.find(row=>row.day==="2026-12-24")?.value,0);
});
test("attention categories may overlap and cannot be added into a fabricated health score",()=>{
  const ticket=item("RISK",{assignee:null,status:"Blocked",statusCategory:"indeterminate",due:"2026-12-20",updated:"2026-12-01T00:00:00Z"});
  const rows=analyticsSignals([ticket],now);assert.equal(rows.find(row=>row.id==="blocked")?.value,1);assert.equal(rows.find(row=>row.id==="overdue")?.value,1);assert.equal(rows.find(row=>row.id==="unowned")?.value,1);assert.equal(filterAnalyticsItems([ticket],{...defaultDashboardFilters(),risk:"quiet"},now).length,1);
});
test("table sorting is stable and missing dates remain last in either direction",()=>{
  const first=item("TEST-2",{due:"2026-12-25"}),later=item("TEST-10",{due:"2026-12-28"}),missing=item("TEST-3");
  assert.deepEqual(sortAnalyticsItems([missing,later,first],"due","asc").map(row=>row.key),["TEST-2","TEST-10","TEST-3"]);assert.deepEqual(sortAnalyticsItems([first,missing,later],"due","desc").map(row=>row.key),["TEST-10","TEST-2","TEST-3"]);assert.equal(sortAnalyticsItems([later,first],"ticket","asc")[0].key,"TEST-2");
});
test("empty or redacted GitHub identities remain unassigned rather than producing a comma-only owner",()=>{
  const mapped=mapGitHubIssue({id:1,number:1,title:"Fixture",html_url:"https://github.com/acme/test/issues/1",state:"open",assignees:[{login:""},{login:" "}],labels:[]},"acme")!;
  assert.equal(mapped.assignee,null);assert.deepEqual(mapped.assignees,[]);assert.equal(analyticsWorkload([mapped],"people")[0].label,"Unassigned");
});
