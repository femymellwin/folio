import {test} from "node:test";
import assert from "node:assert/strict";
import type {WorkItem} from "./types";
import {sampleDashboard} from "./sample.ts";
import {sourceIdentity} from "./sources.ts";
import {mapWorkItem} from "./ado.ts";
import {mapGitHubIssue} from "./github.ts";
import {sprintHealth} from "./sprint-health.ts";
import {matchesScrumSearch,quietDays,scrumBoardColumns,scrumDiscussion,scrumMatches,scrumPeople,scrumSignals,scrumTypeDistribution,uniqueScrumItems} from "./scrum-review.ts";

const now=new Date("2026-12-24T12:00:00Z");
const base:WorkItem={...sampleDashboard(now).issues[0],key:"TEST-1",id:"TEST-1",source:"jira",type:"User Story",summary:"Improve checkout",assignee:"Ana",status:"New",statusCategory:"new",priority:"Medium",labels:[],due:null,created:"2026-12-01T12:00:00Z",updated:now.toISOString(),resolved:null,description:"Explain the expected result and acceptance criteria",remainingSeconds:null,estimateSeconds:null,storyPoints:null};
const item=(key:string,patch:Partial<WorkItem>={}):WorkItem=>({...base,key,id:key,...patch});

test("roll-call counts include all open types once, exclude completed/archived work and retain an ownership queue",()=>{
  const story=item("STORY-1"),task=item("TASK-2",{type:"Task",statusCategory:"indeterminate"}),bug=item("BUG-3",{type:"Bug",status:"Blocked"});
  const rows=scrumPeople([story,story,task,bug,item("DONE-4",{statusCategory:"done",resolved:"2026-12-23T10:00:00Z"}),item("OTHER-5",{assignee:"Bo",type:"Spike",statusCategory:"undefined"}),item("UNASSIGNED-6",{assignee:null}),item("ARCHIVED-7",{source:"github",github:{owner:"acme",repo:"test",number:7,kind:"issue",fields:{Archived:"Yes"}}})],now);
  assert.deepEqual(rows.map(row=>[row.name,row.open.length]),[["Ana",3],["Bo",1],["Unassigned",1]]);
  const ana=rows[0];assert.equal(ana.doing.length,1);assert.equal(ana.blocked.length,1);assert.equal(ana.done.length,1);assert.equal(rows.reduce((sum,row)=>sum+row.open.length,0),5);
});
test("identical ticket keys from different connected ADO organizations remain separate",()=>{
  const ado=(org:string)=>item("A-1",{source:"ado",ado:{org,project:"P",id:1,url:"",iteration:"Sprint",area:""}});
  assert.equal(uniqueScrumItems([ado("one"),ado("two"),ado("one")]).length,2);assert.equal(scrumPeople([ado("one"),ado("two")],now)[0].open.length,2);
});
test("co-assigned GitHub tickets count for each person while the team queue counts each ticket once",()=>{
  const shared=mapGitHubIssue({id:11,number:11,title:"Shared fixture",html_url:"https://github.com/acme/test/issues/11",state:"open",assignees:[{login:"Ana"},{login:"Bo"}],labels:[]},"acme")!;
  const people=scrumPeople([shared,shared],now);assert.deepEqual(people.map(person=>[person.name,person.open.length]),[["Ana",1],["Bo",1]]);assert.equal(uniqueScrumItems(people.flatMap(person=>person.open)).length,1);
  assert.deepEqual(scrumPeople([item("NAME-1",{assignee:"Smith, Jane"})],now).map(person=>person.name),["Smith, Jane"]);
});
test("discussion flags distinguish actionable open work from broad planning observations",()=>{
  assert.equal(scrumMatches(base,"attention",now),false,"missing estimates alone are not an urgent stand-up flag");
  for(const row of [item("BLOCK-2",{status:"On hold"}),item("QUIET-3",{statusCategory:"indeterminate",updated:"2026-12-21T12:00:00Z"}),item("DUE-4",{due:"2026-12-23"}),item("OWNER-5",{assignee:null})])assert.equal(scrumMatches(row,"attention",now),true);
  assert.equal(scrumMatches(item("DONE-6",{statusCategory:"done",labels:["blocked"],due:"2026-12-01"}),"attention",now),false);
  assert.deepEqual(scrumSignals(item("DONE-6",{statusCategory:"done",labels:["blocked"]}),now),[]);
  assert.ok(scrumDiscussion(item("BLOCK-7",{status:"Blocked"}),now)[0].includes("blocking"));assert.ok(scrumDiscussion(base,now)[0].includes("ready to start"));
});
test("quiet and deadline filters handle exact boundaries and unavailable dates",()=>{
  assert.equal(quietDays(item("BAD-1",{updated:"unavailable"}),now),null);
  assert.equal(scrumMatches(item("QUIET-1",{statusCategory:"indeterminate",updated:"2026-12-21T12:00:01Z"}),"quiet",now),false);
  assert.equal(scrumMatches(item("QUIET-2",{statusCategory:"indeterminate",updated:"2026-12-21T12:00:00Z"}),"quiet",now),true);
  assert.equal(scrumMatches(item("OLD-TODO",{updated:"2026-01-01"}),"quiet",now),false);
  assert.equal(scrumMatches(item("DUE-1",{due:"2026-12-31"}),"due",now),true);assert.equal(scrumMatches(item("DUE-2",{due:"2027-01-01"}),"due",now),false);
  assert.equal(scrumMatches(item("ACTIVE-1",{statusCategory:"indeterminate"}),"active",now),true);
});
test("workflow columns merge repeated display states without placing tickets in multiple columns",()=>{
  const items=[item("A-1",{status:"Active",statusCategory:"indeterminate",statusId:"Development"}),item("A-2",{status:"Active",statusCategory:"indeterminate",statusId:"QA"}),item("A-3",{status:"New",statusId:"Development"}),item("A-4",{status:"Closed",statusCategory:"done",statusId:"Done"})];
  const columns=scrumBoardColumns(items);assert.equal(columns.length,3);assert.equal(columns.find(column=>column.name==="Active")?.itemIds.length,2);
  for(const row of items)assert.equal(columns.filter(column=>column.itemIds.includes(sourceIdentity(row))).length,1);
  assert.deepEqual(columns.map(column=>column.name),["New","Active","Closed"]);
});
test("type breakdowns reconcile with loaded unique items and search includes description and owner",()=>{
  const items=[base,base,item("BUG-1",{type:"Bug"}),item("TASK-1",{type:"Task"}),item("TEST-2",{type:"Test Case"})];
  assert.equal(scrumTypeDistribution(items).reduce((sum,row)=>sum+row.count,0),4);assert.equal(matchesScrumSearch(base,"acceptance criteria"),true);assert.equal(matchesScrumSearch(base,"ANA"),true);assert.equal(matchesScrumSearch(base,"not in this ticket"),false);
});
test("ADO completion uses a returned close date and descriptions identify preview limits",()=>{
  const raw={id:1,fields:{"System.Title":"Fixture","System.State":"Closed","System.WorkItemType":"Task","System.ChangedDate":"2026-12-23T10:00:00Z","System.Description":"<p>"+"x".repeat(6200)+"</p>"}};
  const mapped=mapWorkItem(raw,"acme","AC",new Map([["Task|Closed","done"]]));assert.equal(mapped.resolved,null);assert.equal(mapped.description.length,6000);assert.equal(mapped.descriptionComplete,false);
  const closed=mapWorkItem({...raw,fields:{...raw.fields,"Microsoft.VSTS.Common.ClosedDate":"2026-12-22T12:00:00Z"}},"acme","AC",new Map([["Task|Closed","done"]]));
  assert.equal(scrumPeople([closed],now)[0].done.length,0,"a later edit must not be presented as yesterday's completion");
});
test("missing sprint dates leave capacity unknown while planning checks stay available",()=>{
  const health=sprintHealth({start:null,finish:null,items:[base],workingDays:["monday"],teamDaysOff:[],capacity:[{name:"Ana",perDay:6,daysOff:0}],previousOpen:[]},now);
  assert.equal(health.load[0].capacityLeft,null);assert.equal(health.load[0].overloaded,false);assert.ok(health.signals.some(signal=>signal.id==="no-estimate"));assert.equal(scrumMatches(base,"attention",now),false);
});
