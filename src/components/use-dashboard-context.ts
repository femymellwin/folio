"use client";
import {useEffect,useState} from "react";
import type {DashboardContext} from "@/lib/workspace-profile";
import type {WorkItem} from "@/lib/types";
import type {GitHubProjectPage} from "@/lib/github";
import type {ExplorerResult} from "@/lib/workspace-model";
export type TeamFocusRead={items:WorkItem[];coverage:string;complete:boolean;readAt:string;stale?:boolean};
export function dashboardContextUrl(context:DashboardContext){
  if(context.source==="github")return "/api/github?"+new URLSearchParams({action:"project-page",org:context.org,number:String(context.number)});
  if(context.source==="ado")return "/api/ado?"+new URLSearchParams({action:"focus",org:context.org,project:context.project,team:context.team,iteration:context.iteration});
  return "/api/workspace?"+new URLSearchParams({action:context.kind,target:context.id,jql:"resolution = Unresolved ORDER BY Rank ASC"});
}
export function useDashboardContext(context:DashboardContext|null,enabled:boolean,revision:string){
  const key=context?dashboardContextUrl(context):"";
  const [state,setState]=useState<{key:string;revision:string;data:TeamFocusRead|null;error:string}>({key:"",revision:"",data:null,error:""});
  useEffect(()=>{
    if(!enabled||!key||!context)return;
    const abort=new AbortController();
    fetch(key,{signal:abort.signal}).then(async response=>{const body=await response.json();if(!response.ok)throw Object.assign(new Error(body.error??"Could not read the selected team scope."),{status:response.status});return body;}).then(body=>{
      if(abort.signal.aborted)return;
      let read:TeamFocusRead;
      if(context.source==="github"){
        const page=body as GitHubProjectPage&{stale?:boolean};
        const complete=page.nextCursor===null&&page.restricted===0&&page.items.length===page.totalCount;
        read={items:page.project.closed?[]:page.items,complete,stale:page.stale,readAt:page.readAt,coverage:`${page.stale?"Saved server view. ":""}${page.items.length+page.restricted} of ${page.totalCount} project entries checked. ${complete?"All entries checked.":"First page only; more or restricted items may exist."} Closed and archived items hidden.${page.project.closed?" This project is closed.":""}${page.restricted?` ${page.restricted} restricted entries excluded.`:""}${page.warnings?.length?" "+page.warnings.join(" "):""}`};
      }else if(context.source==="jira"){
        const page=body as ExplorerResult,complete=!page.next;
        read={items:page.issues,complete,readAt:new Date().toISOString(),coverage:`${page.issues.length} open issues checked${page.total!=null?` of ${page.total}`:""}. ${complete?"No next page returned.":"First 50 only; more issues available in Boards & sprints."}${page.notices.length?" "+page.notices.join(" "):""}`};
      }else read={items:body.items,complete:body.complete,readAt:new Date().toISOString(),coverage:`${body.collected} of ${body.total} sprint entries checked. ${body.complete?"All entries checked.":"First 100 only; open Sprint & board for the wider view."} Closed items hidden.`};
      setState({key,revision,data:read,error:""});
    }).catch(cause=>{if(!abort.signal.aborted)setState(previous=>({key,revision,data:previous.key===key&&![400,401,403,404].includes(cause?.status)&&previous.data?{...previous.data,stale:true}:null,error:cause instanceof Error?cause.message:"Could not read this scope."}));});
    return()=>abort.abort();
  },[key,enabled,revision,context]);
  const sameScope=state.key===key,current=sameScope&&state.revision===revision;
  return {data:enabled&&sameScope?state.data:null,error:enabled&&current?state.error:"",loading:enabled&&!!key&&!current};
}
