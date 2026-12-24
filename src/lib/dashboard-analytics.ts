import type {WorkItem} from "./types";
import {sourceIdentity} from "./sources.ts";
import {isBlockedWork,dueBucket} from "./work-presentation.ts";
import {matchesScrumSearch,scrumOwners,scrumMatches,uniqueScrumItems} from "./scrum-review.ts";

export type AgeBand="week"|"fortnight"|"month"|"two-months"|"older"|"unknown";
export type FlowGroup="todo"|"active"|"blocked"|"other";
export type PriorityGroup="critical"|"high"|"medium"|"low"|"unset"|"other";
export type DashboardRisk="blocked"|"overdue"|"due"|"quiet"|"unowned";
export type DashboardFilters={owner:string;project:string;type:string;age:AgeBand|"all";flow:FlowGroup|"all";priority:PriorityGroup|"all";risk:DashboardRisk|"all";query:string};
export const defaultDashboardFilters=():DashboardFilters=>({owner:"",project:"",type:"",age:"all",flow:"all",priority:"all",risk:"all",query:""});
export const AGE_BANDS:{id:AgeBand;label:string;color:string}[]=[{id:"week",label:"0–7 days",color:"#4085d6"},{id:"fortnight",label:"8–14 days",color:"#2874b7"},{id:"month",label:"15–30 days",color:"#14649c"},{id:"two-months",label:"31–60 days",color:"#365e89"},{id:"older",label:"61+ days",color:"#63768d"},{id:"unknown",label:"Date unavailable",color:"#aab4c4"}];
export const FLOW_GROUPS:{id:FlowGroup;label:string;color:string}[]=[{id:"todo",label:"To do",color:"#2b70cc"},{id:"active",label:"In progress",color:"#00877d"},{id:"blocked",label:"Blocked",color:"#c3355c"},{id:"other",label:"Other open states",color:"#8b72af"}];
export const PRIORITY_GROUPS:{id:PriorityGroup;label:string;color:string}[]=[{id:"critical",label:"Critical / highest",color:"#bc315b"},{id:"high",label:"High",color:"#b66b18"},{id:"medium",label:"Medium",color:"#2774bc"},{id:"low",label:"Low",color:"#2b8d80"},{id:"unset",label:"Not set",color:"#9ba9ba"},{id:"other",label:"Other priorities",color:"#82729b"}];
export function dashboardProjectId(item:WorkItem){return JSON.stringify([item.source??"jira",item.ado?.org??item.github?.owner??"",item.projectKey||item.projectName]);}
export function dashboardAge(item:WorkItem,now:Date):AgeBand{const created=Date.parse(item.created),days=(now.getTime()-created)/86400000;if(!Number.isFinite(days)||days<0)return "unknown";return days<8?"week":days<15?"fortnight":days<31?"month":days<61?"two-months":"older";}
export function dashboardFlow(item:WorkItem):FlowGroup{return isBlockedWork(item)?"blocked":item.statusCategory==="new"?"todo":item.statusCategory==="indeterminate"?"active":"other";}
export function dashboardPriority(item:WorkItem):PriorityGroup{const value=item.priority.trim().toLowerCase();return /^(highest|critical|blocker|p0|1)$/.test(value)?"critical":/^(high|major|p1|2)$/.test(value)?"high":/^(medium|normal|p2|3)$/.test(value)?"medium":/^(low|lowest|minor|p3|p4|4|5)$/.test(value)?"low":!value||/^(none|not set|unassigned|undefined|unknown)$/.test(value)?"unset":"other";}
export function dashboardRiskMatches(item:WorkItem,risk:DashboardRisk,now:Date){return risk==="blocked"?isBlockedWork(item):risk==="overdue"?dueBucket(item,now)==="overdue":risk==="due"?["today","soon"].includes(dueBucket(item,now)):risk==="quiet"?scrumMatches(item,"quiet",now):scrumOwners(item)[0]==="Unassigned";}
export function filterAnalyticsItems(items:WorkItem[],filters:DashboardFilters,now:Date){return uniqueScrumItems(items).filter(item=>item.statusCategory!=="done"&&(!filters.owner||scrumOwners(item).includes(filters.owner))&&(!filters.project||dashboardProjectId(item)===filters.project)&&(!filters.type||item.type===filters.type)&&(filters.age==="all"||dashboardAge(item,now)===filters.age)&&(filters.flow==="all"||dashboardFlow(item)===filters.flow)&&(filters.priority==="all"||dashboardPriority(item)===filters.priority)&&(filters.risk==="all"||dashboardRiskMatches(item,filters.risk,now))&&matchesScrumSearch(item,filters.query));}
export type AnalyticsRow={id:string;label:string;value:number;color:string;detail?:string};
export function analyticsDistribution(items:WorkItem[],dimension:"flow"|"age"|"priority",now:Date):AnalyticsRow[]{
  const definitions=dimension==="flow"?FLOW_GROUPS:dimension==="age"?AGE_BANDS:PRIORITY_GROUPS;
  return definitions.map(row=>({id:row.id,label:row.label,color:row.color,value:items.filter(item=>(dimension==="flow"?dashboardFlow(item):dimension==="age"?dashboardAge(item,now):dashboardPriority(item))===row.id).length}));
}
export function analyticsWorkload(items:WorkItem[],dimension:"people"|"projects"|"types"|"priorities"):AnalyticsRow[]{
  if(dimension==="priorities")return PRIORITY_GROUPS.map(row=>({id:row.id,label:row.label,color:row.color,value:items.filter(item=>dashboardPriority(item)===row.id).length})).filter(row=>row.value>0);
  const groups=new Map<string,AnalyticsRow>();
  for(const item of uniqueScrumItems(items)){
    const keys=dimension==="people"?scrumOwners(item):[dimension==="projects"?dashboardProjectId(item):item.type];
    for(const id of keys){const row=groups.get(id)??{id,label:dimension==="projects"?item.projectName||item.projectKey||"Unnamed project":id,value:0,color:dimension==="people"?"#177b86":dimension==="projects"?"#2a6fb6":/bug|defect/i.test(id)?"#be3a60":/task/i.test(id)?"#2b75c2":/story|backlog|requirement/i.test(id)?"#00887a":/epic|feature/i.test(id)?"#8160b3":"#6e8097",detail:dimension==="projects"?[item.source??"jira",item.ado?.org??item.github?.owner??"",item.projectKey].filter(Boolean).join(" · "):undefined};row.value++;groups.set(id,row);}
  }
  return [...groups.values()].sort((a,b)=>b.value-a.value||a.label.localeCompare(b.label));
}
export function analyticsSignals(items:WorkItem[],now:Date){return ([{id:"blocked",label:"Blocked",color:"#c3355c"},{id:"overdue",label:"Overdue",color:"#a94452"},{id:"due",label:"Due in the next 7 days",color:"#ae7616"},{id:"quiet",label:"Quiet in progress · 3d+",color:"#947036"},{id:"unowned",label:"Needs an owner",color:"#8260ad"}] as const).map(row=>({...row,value:items.filter(item=>dashboardRiskMatches(item,row.id,now)).length}));}
/** This is a profile of the latest update on tickets open now, never reconstructed change history. */
export function latestUpdateProfile(items:WorkItem[],now:Date,days=14){
  const today=Date.parse(now.toISOString().slice(0,10)+"T00:00:00Z"),rows=Array.from({length:days},(_,index)=>({day:new Date(today-(days-index-1)*86400000).toISOString().slice(0,10),value:0}));
  let outside=0;
  for(const item of uniqueScrumItems(items)){const stamp=Date.parse(item.updated),row=Number.isFinite(stamp)&&stamp<=now.getTime()?rows.find(row=>row.day===new Date(stamp).toISOString().slice(0,10)):undefined;if(row)row.value++;else outside++;}
  return {rows,outside,observed:rows.reduce((sum,row)=>sum+row.value,0)};
}
export type DashboardSort="attention"|"ticket"|"priority"|"owner"|"due"|"updated";
export function sortAnalyticsItems(items:WorkItem[],sort:DashboardSort,direction:"asc"|"desc"){
  if(sort==="attention")return items;
  const sign=direction==="asc"?1:-1;
  return [...items].sort((a,b)=>{
    let difference=0;
    if(sort==="due"||sort==="updated"){
      const av=Date.parse((sort==="due"?a.due:a.updated)??""),bv=Date.parse((sort==="due"?b.due:b.updated)??"");
      if(!Number.isFinite(av)||!Number.isFinite(bv))return Number.isFinite(av)?-1:Number.isFinite(bv)?1:sourceIdentity(a).localeCompare(sourceIdentity(b));
      difference=av-bv;
    }else if(sort==="priority")difference=PRIORITY_GROUPS.findIndex(row=>row.id===dashboardPriority(a))-PRIORITY_GROUPS.findIndex(row=>row.id===dashboardPriority(b));
    else difference=(sort==="owner"?scrumOwners(a).join(", "):a.key).localeCompare(sort==="owner"?scrumOwners(b).join(", "):b.key,undefined,{numeric:true});
    return difference*sign||sourceIdentity(a).localeCompare(sourceIdentity(b));
  });
}
