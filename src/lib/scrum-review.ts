import type {WorkItem} from "./types";
import {sourceIdentity} from "./sources.ts";
import {dueBucket,isBlockedWork} from "./work-presentation.ts";

export type ScrumLens="all"|"attention"|"active"|"blocked"|"quiet"|"due"|"unassigned";
export const SCRUM_LENSES:Record<ScrumLens,string>={all:"All open",attention:"Needs follow-up",active:"In progress",blocked:"Blocked",quiet:"Quiet · 3d+",due:"Due soon",unassigned:"Unassigned"};
export const scrumOwner=(item:WorkItem)=>item.assignee?.trim()||"Unassigned";
export function scrumOwners(item:WorkItem){const owners=[...new Set((item.assignees??[]).map(name=>name.trim()).filter(Boolean))];return owners.length?owners:[scrumOwner(item)];}
export function uniqueScrumItems(items:WorkItem[]){return [...new Map(items.filter(item=>item.github?.fields?.Archived!=="Yes").map(item=>[sourceIdentity(item),item])).values()];}
export function quietDays(item:WorkItem,now:Date){const at=Date.parse(item.updated);return Number.isFinite(at)?Math.max(0,Math.floor((now.getTime()-at)/86400000)):null;}
export function scrumMatches(item:WorkItem,lens:ScrumLens,now:Date):boolean{
  if(item.statusCategory==="done"||item.github?.fields?.Archived==="Yes")return false;
  if(lens==="all")return true;
  if(lens==="active")return item.statusCategory==="indeterminate";
  if(lens==="blocked")return isBlockedWork(item);
  if(lens==="quiet")return item.statusCategory==="indeterminate"&&(quietDays(item,now)??0)>=3;
  if(lens==="due")return ["overdue","today","soon"].includes(dueBucket(item,now));
  if(lens==="unassigned")return scrumOwners(item)[0]==="Unassigned";
  return (["blocked","quiet","due","unassigned"] as const).some(flag=>scrumMatches(item,flag,now));
}
export function scrumSignals(item:WorkItem,now:Date){
  if(!scrumMatches(item,"all",now))return [];
  const result:{id:string;label:string;tone:string;prompt:string}[]=[];
  if(isBlockedWork(item))result.push({id:"blocked",label:"Blocked",tone:"danger",prompt:"What is blocking this ticket, who can help, and what is the next step to unblock it?"});
  const due=dueBucket(item,now);
  if(["overdue","today","soon"].includes(due))result.push({id:"due",label:due==="overdue"?"Overdue":due==="today"?"Due today":"Due within 7 days",tone:due==="overdue"?"danger":"warning",prompt:"Is the due date still achievable? What must happen next?"});
  if(scrumMatches(item,"quiet",now))result.push({id:"quiet",label:`No update in ${quietDays(item,now)}d`,tone:"warning",prompt:"What progress has been made since the last recorded update? Does anything need help?"});
  if(scrumOwners(item)[0]==="Unassigned")result.push({id:"unassigned",label:"Needs an owner",tone:"violet",prompt:"Who will own the next step on this ticket?"});
  return result;
}
export function scrumDiscussion(item:WorkItem,now:Date){
  const signals=scrumSignals(item,now);
  return signals.length?signals.slice(0,2).map(signal=>signal.prompt):[item.statusCategory==="new"?"What is the next step, and is this ticket ready to start?":"What changed since the last stand-up, and what is the next step?"];
}
export function orderScrumItems(items:WorkItem[],now:Date){
  const score=(item:WorkItem)=>(isBlockedWork(item)?1000:0)+(dueBucket(item,now)==="overdue"?500:0)+(scrumMatches(item,"quiet",now)?200:0)+(scrumOwners(item)[0]==="Unassigned"?100:0)+(item.statusCategory==="indeterminate"?50:0);
  return uniqueScrumItems(items).sort((a,b)=>score(b)-score(a)||a.key.localeCompare(b.key,undefined,{numeric:true}));
}
export function matchesScrumSearch(item:WorkItem,search:string){return !search.trim()||[item.key,item.summary,item.description,item.type,item.status,scrumOwner(item),item.priority,...item.labels].join(" ").toLocaleLowerCase().includes(search.trim().toLocaleLowerCase());}
export function scrumPeople(items:WorkItem[],now:Date){
  const unique=uniqueScrumItems(items),yesterday=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate())-86400000).toISOString().slice(0,10);
  return [...new Set(unique.flatMap(scrumOwners))].sort((a,b)=>a==="Unassigned"?1:b==="Unassigned"?-1:a.localeCompare(b,undefined,{sensitivity:"base"})).map(name=>{
    const own=unique.filter(item=>scrumOwners(item).includes(name)),open=orderScrumItems(own.filter(item=>item.statusCategory!=="done"),now);
    return {name,open,doing:open.filter(item=>item.statusCategory==="indeterminate"),todo:open.filter(item=>item.statusCategory==="new"),blocked:open.filter(isBlockedWork),quiet:open.filter(item=>scrumMatches(item,"quiet",now)),due:open.filter(item=>scrumMatches(item,"due",now)),attention:open.filter(item=>scrumMatches(item,"attention",now)),done:own.filter(item=>item.statusCategory==="done"&&item.resolved?.slice(0,10)===yesterday)};
  });
}
export type ScrumPerson=ReturnType<typeof scrumPeople>[number];
export function scrumBoardColumns(items:WorkItem[]){
  const groups=new Map<string,{id:string;name:string;statusIds:string[];itemIds:string[];rank:number}>();
  for(const item of uniqueScrumItems(items)){
    const name=item.status.trim()||"Other",id=JSON.stringify([name.toLocaleLowerCase(),item.statusCategory]);
    const row=groups.get(id)??{id,name,statusIds:[],itemIds:[],rank:item.statusCategory==="done"?3:item.statusCategory==="indeterminate"?1:item.statusCategory==="new"?0:2};
    row.statusIds=[...new Set([...row.statusIds,item.statusId??item.status])];row.itemIds.push(sourceIdentity(item));groups.set(id,row);
  }
  return [...groups.values()].sort((a,b)=>a.rank-b.rank||a.name.localeCompare(b.name));
}
export function scrumTypeDistribution(items:WorkItem[]){
  const groups=new Map<string,{name:string;count:number;color:string}>();
  for(const item of uniqueScrumItems(items)){
    const name=item.type.trim()||"Other",id=name.toLocaleLowerCase();
    const row=groups.get(id)??{name,count:0,color:/bug|defect/i.test(name)?"#bf3659":/task/i.test(name)?"#2c65c8":/story|backlog|requirement/i.test(name)?"#008578":/epic/i.test(name)?"#8053be":/feature/i.test(name)?"#ab6d16":"#687b94"};row.count++;groups.set(id,row);
  }
  return [...groups.values()].sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name));
}
