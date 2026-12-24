import type {DashboardData,WorkItem} from "./types";
import {sourceIdentity} from "./sources.ts";
import {dueBucket,isBlockedWork} from "./work-presentation.ts";
import {scoreItem} from "./insights.ts";
export type FocusLens="attention"|"all"|"active"|"due"|"blocked";
/** Only provider-personal collections belong in the default dashboard. */
export function personalOpenItems(data:Pick<DashboardData,"issues"|"waiting"|"watching">){return [...new Map([...data.issues,...data.waiting,...data.watching].filter(item=>item.statusCategory!=="done").map(item=>[sourceIdentity(item),item])).values()];}
export function focusReasons(item:WorkItem,now:Date):string[]{
  if(item.statusCategory==="done")return [];
  const reasons:string[]=[],bucket=dueBucket(item,now);
  if(isBlockedWork(item))reasons.push("Blocked");
  if(bucket==="overdue")reasons.push("Overdue");else if(bucket==="today")reasons.push("Due today");else if(bucket==="soon")reasons.push("Due within 7 days");
  if(/^(highest|critical|blocker|high|major)$/i.test(item.priority)||item.labels.some(label=>/(^|[\s:/_-])(p0|p1|urgent|critical|high)($|[\s:/_-])/i.test(label)))reasons.push("High priority");
  if(item.statusCategory==="indeterminate")reasons.push(now.getTime()-Date.parse(item.updated)>=7*86400000?"In progress · quiet for 7+ days":"In progress");
  return reasons;
}
export function focusMatches(item:WorkItem,lens:FocusLens,now:Date){if(item.statusCategory==="done")return false;return lens==="all"||lens==="attention"&&focusReasons(item,now).length>0||lens==="active"&&item.statusCategory==="indeterminate"||lens==="blocked"&&isBlockedWork(item)||lens==="due"&&["overdue","today","soon"].includes(dueBucket(item,now));}
export function focusItems(data:Pick<DashboardData,"issues"|"waiting"|"watching">,now:Date){return personalOpenItems(data).sort((a,b)=>focusReasons(b,now).length-focusReasons(a,now).length||scoreItem(b,now).score-scoreItem(a,now).score||a.key.localeCompare(b.key));}
export function personalRelationship(item:WorkItem,data:Pick<DashboardData,"issues"|"waiting"|"watching">){const id=sourceIdentity(item);return data.issues.some(row=>sourceIdentity(row)===id)?"Assigned to you":data.waiting.some(row=>sourceIdentity(row)===id)?"Reported by you":"Watching";}
