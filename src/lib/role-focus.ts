import type {WorkItem} from "./types";
import {focusMatches,focusReasons,type FocusLens} from "./personal-focus.ts";
import {sourceIdentity} from "./sources.ts";
import {ROLE_DETAILS,type WorkspaceRole} from "./workspace-profile.ts";
export type RoleLens=FocusLens|"stale"|"unowned"|"priority"|"readiness";
export const ROLE_LENS_LABELS:Record<RoleLens,string>={attention:"Needs attention",all:"All open work",active:"In progress",due:"Due soon & overdue",blocked:"Blocked",stale:"Quiet in progress · 7d+",unowned:"No owner",priority:"High priority",readiness:"Needs refinement"};
export const roleMetrics:Record<WorkspaceRole,RoleLens[]>={contributor:["attention","due","active","all"],"scrum-master":["blocked","stale","active","all"],"product-owner":["priority","unowned","readiness","all"],"engineering-manager":["attention","due","stale","unowned"]};
export function roleReasons(item:WorkItem,role:WorkspaceRole,now:Date){
  if(item.statusCategory==="done")return [];
  const reasons=focusReasons(item,now);
  if(role!=="contributor"&&!item.assignee)reasons.push("No owner");
  if(role==="product-owner"&&item.statusCategory==="new"&&item.storyPoints==null&&item.estimateSeconds==null)reasons.push("No estimate returned");
  return reasons;
}
export function roleMatches(item:WorkItem,lens:RoleLens,now:Date){
  if(item.statusCategory==="done"||item.github?.fields?.Archived==="Yes")return false;
  if(lens==="stale")return item.statusCategory==="indeterminate"&&now.getTime()-Date.parse(item.updated)>=7*86400000;
  if(lens==="unowned")return !item.assignee;
  if(lens==="priority")return focusReasons(item,now).includes("High priority");
  if(lens==="readiness")return item.statusCategory==="new"&&(!item.assignee||item.storyPoints==null&&item.estimateSeconds==null);
  return focusMatches(item,lens,now);
}
export function roleOpenItems(items:WorkItem[],role:WorkspaceRole,now:Date){
  const order=roleMetrics[role];
  const weight=(item:WorkItem)=>order.reduce((sum,lens,index)=>sum+(roleMatches(item,lens,now)?2**(order.length-index)*10:0),0)+roleReasons(item,role,now).length;
  return [...new Map(items.filter(item=>roleMatches(item,"all",now)).map(item=>[sourceIdentity(item),item])).values()].sort((a,b)=>weight(b)-weight(a)||a.key.localeCompare(b.key));
}
export function roleHeading(role:WorkspaceRole,team:boolean){return {title:ROLE_DETAILS[role].title,description:ROLE_DETAILS[role].description,scope:team?"Selected team scope":"Personal work only"};}
