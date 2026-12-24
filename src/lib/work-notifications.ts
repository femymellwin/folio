import type {WorkItem,SourceId} from "./types";
import {sourceIdentity} from "./sources.ts";
import {focusReasons} from "./personal-focus.ts";
import {issueTargetUrl} from "./external-links.ts";
export type NoticeReference={identity:string;key:string;title:string;source:SourceId;href:string|null};
export type WorkNotice={id:string;at:string;title:string;message:string;kind:"ready"|"new"|"attention"|"discovery";count:number;read:boolean;items:NoticeReference[];batch?:string};
export type WorkNoticeState={initialized:boolean;known:Record<string,{attention:boolean;updated:string}>;notices:WorkNotice[];popups:boolean;toastId:string|null;batchCounts:Record<string,number>;lastPersonalAt:string;personalScopes:string[]};
export const emptyWorkNotices=():WorkNoticeState=>({initialized:false,known:{},notices:[],popups:true,toastId:null,batchCounts:{},lastPersonalAt:"",personalScopes:[]});
export function safeNoticeHref(href:string|null,source:SourceId,site:string):string|null{
  if(!href)return null;try{const url=new URL(href);if(url.protocol!=="https:"||url.username||url.password)return null;
    if(source==="github")return url.hostname==="github.com"&&(/^\/[^/]+\/[^/]+\/(issues|pull)\/[1-9]\d*$/.test(url.pathname)||/^\/orgs\/[^/]+\/projects\/[1-9]\d*$/.test(url.pathname))?url.href:null;
    if(source==="ado")return url.hostname==="dev.azure.com"&&/\/_workitems\/edit\/[1-9]\d*$/.test(url.pathname)?url.href:null;
    return url.origin===new URL(site).origin&&/^\/browse\/[A-Z][A-Z0-9_]*-\d+$/.test(url.pathname)?url.href:null;
  }catch{return null;}
}
/** Persist small references and seen IDs; never descriptions or credentials. */
export function observeWork(previous:WorkNoticeState,personal:WorkItem[],discovered:WorkItem[],batch:string,site:string,now:Date):WorkNoticeState{
  const all=[...new Map([...personal,...discovered].filter(item=>item.statusCategory!=="done").map(item=>[sourceIdentity(item),item])).values()],personalIds=new Set(personal.map(sourceIdentity));
  const scopeOf=(item:WorkItem)=>(item.source??"jira")+":"+(item.github?.owner??item.ado?.org??"").toLowerCase(),scopes=[...new Set(personal.map(scopeOf))],teamOpen=discovered.filter(item=>item.statusCategory!=="done"&&!personalIds.has(sourceIdentity(item))),previousCount=previous.batchCounts[batch]??0,delta=Math.max(0,teamOpen.length-previousCount);
  const knownSize=Object.keys(previous.known).length,known={...previous.known},fresh:WorkItem[]=[],attention:WorkItem[]=[],team:WorkItem[]=[];let changed=!previous.initialized;
  for(const item of all){const id=sourceIdentity(item),before=known[id],needsAttention=focusReasons(item,now).length>0;
    if(!before){if(personalIds.has(id)){if(knownSize<2500||!previous.personalScopes.includes(scopeOf(item))||Date.parse(item.updated)>Date.parse(previous.lastPersonalAt))fresh.push(item);}else team.push(item);}else if(!before.attention&&needsAttention&&personalIds.has(id))attention.push(item);
    if(!before||before.attention!==needsAttention||before.updated!==item.updated){known[id]={attention:needsAttention,updated:item.updated};changed=true;}
  }
  if(teamOpen.length>previousCount)changed=true;
  if(!changed)return previous;
  let state:WorkNoticeState={...previous,initialized:true,known:Object.fromEntries(Object.entries(known).slice(-2500)),lastPersonalAt:now.toISOString(),personalScopes:[...new Set([...previous.personalScopes,...scopes])],batchCounts:Object.fromEntries(Object.entries({...previous.batchCounts,...(batch?{[batch]:Math.max(previousCount,teamOpen.length)}:{})}).slice(-20)),notices:[...previous.notices]};
  const refs=(items:WorkItem[])=>items.slice(0,5).map(item=>({identity:sourceIdentity(item),key:item.key,title:item.summary,source:item.source??"jira" as SourceId,href:issueTargetUrl(item,site)}));
  function add(kind:WorkNotice["kind"],title:string,message:string,items:WorkItem[],batchId?:string){
    const existing=batchId?state.notices.find(notice=>notice.batch===batchId):null;
    if(existing){state.notices=state.notices.map(notice=>notice.id===existing.id?{...notice,count:notice.count+items.length,message:`${(notice.count+items.length).toLocaleString()} additional open items discovered in this requested read.`,items:[...notice.items,...refs(items)].slice(0,5)}:notice);return;}
    const id=kind+":"+now.getTime()+":"+(items[0]?sourceIdentity(items[0]):"summary");
    const notice:WorkNotice={id,at:now.toISOString(),title,message,kind,count:items.length,read:false,items:refs(items),...(batchId?{batch:batchId}:{})};
    state={...state,notices:[notice,...state.notices].slice(0,40),toastId:state.popups?id:state.toastId};
  }
  if(!previous.initialized){const focused=personal.filter(item=>focusReasons(item,now).length);if(personal.length)add("ready","Your focus is ready",`${focused.length} need attention across ${personal.filter(item=>item.statusCategory!=="done").length} personal open items.`,focused.length?focused:personal);}
  else if(fresh.length)add("new",`${fresh.length} new personal ${fresh.length===1?"item":"items"}`,"New open work connected to you was found during the latest check.",fresh);
  else if(attention.length)add("attention",`${attention.length} ${attention.length===1?"item needs":"items need"} attention`,"Your open work has a new risk, deadline or active status.",attention);
  const discoveredNow=delta?team.slice(-delta):[];
  if(discoveredNow.length)add("discovery","Additional work discovered",`${discoveredNow.length} additional open items discovered in this requested read.`,discoveredNow,batch);
  return state;
}
export function decodeWorkNotices(raw:string|null):WorkNoticeState{
  try{const value=JSON.parse(raw??"null");if(!value||typeof value!=="object")return emptyWorkNotices();
    const known=Object.fromEntries(Object.entries(value.known??{}).filter(([key,row])=>key.length<300&&row&&typeof row==="object"&&"attention"in row&&typeof row.attention==="boolean"&&"updated"in row&&typeof row.updated==="string").slice(-2500));
    const notices=(Array.isArray(value.notices)?value.notices:[]).filter((row:WorkNotice)=>row&&typeof row.id==="string"&&typeof row.title==="string"&&typeof row.message==="string"&&Number.isFinite(Date.parse(row.at))&&Array.isArray(row.items)).slice(0,40).map((row:WorkNotice)=>({...row,items:row.items.filter(item=>item&&typeof item.identity==="string"&&typeof item.key==="string"&&typeof item.title==="string"&&["jira","ado","github"].includes(item.source)).slice(0,5)}));
    return {initialized:!!value.initialized,known:known as WorkNoticeState["known"],notices,popups:value.popups!==false,toastId:null,batchCounts:Object.fromEntries(Object.entries(value.batchCounts??{}).filter(([,count])=>typeof count==="number"&&Number.isFinite(count)).slice(-20)) as Record<string,number>,lastPersonalAt:typeof value.lastPersonalAt==="string"?value.lastPersonalAt:"",personalScopes:Array.isArray(value.personalScopes)?value.personalScopes.filter((scope:unknown)=>typeof scope==="string").slice(-200):[]};
  }catch{return emptyWorkNotices();}
}
