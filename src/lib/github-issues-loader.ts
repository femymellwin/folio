import type {GitHubIssuePage} from "./github";
import type {WorkItem} from "./types";
export type GitHubIssueProgress={org:string;state:"loading"|"ready"|"paused"|"error";pages:number;totalPages:number|null;count:number;readAt:string|null;message:string;unreadable:number;stale:boolean};
export type GitHubIssuesRead={issues:WorkItem[];status:GitHubIssueProgress[];loading:boolean;complete:boolean;stale:boolean;readAt:string};
type PageRead=GitHubIssuePage&{stale?:boolean};
/** Emit each page as it arrives; unrelated organizations and personal refreshes never hold it back. */
export async function collectGitHubIssuePages(orgs:string[],readPage:(org:string,page:number)=>Promise<PageRead>,onProgress:(read:GitHubIssuesRead)=>void,{signal,concurrency=3,pageLimit=5000}:{signal?:AbortSignal;concurrency?:number;pageLimit?:number}={}):Promise<GitHubIssuesRead>{
  const names=[...new Set(orgs)],items=new Map(names.map(org=>[org,new Map<string,WorkItem>()])),started=new Date().toISOString();
  const status:GitHubIssueProgress[]=names.map(org=>({org,state:"loading",pages:0,totalPages:null,count:0,readAt:null,message:"",unreadable:0,stale:false}));
  function snapshot():GitHubIssuesRead{return {issues:[...items.values()].flatMap(value=>[...value.values()]),status:status.map(entry=>({...entry})),loading:status.some(entry=>entry.state==="loading"),complete:status.length>0&&status.every(entry=>entry.state==="ready"),stale:status.some(entry=>entry.stale),readAt:status.flatMap(entry=>entry.readAt?[entry.readAt]:[]).sort().at(-1)??started};}
  function emit(){const value=snapshot();if(!signal?.aborted)onProgress(value);return value;}
  emit();let cursor=0;
  await Promise.all(Array.from({length:Math.min(names.length,Math.max(1,concurrency))},async()=>{
    while(cursor<names.length&&!signal?.aborted){
      const index=cursor++,entry=status[index],rows=items.get(entry.org)!;let page:number|null=1;
      try{
        for(let guard=0;page!==null&&guard<5000&&!signal?.aborted;guard++){
          const read=await readPage(entry.org,page);if(signal?.aborted)return;
          if(read.org!==entry.org||read.page!==page||!Array.isArray(read.items)||read.nextPage!==null&&read.nextPage!==page+1)throw new Error("GitHub returned an inconsistent issue page. Retry the read.");
          for(const item of read.items)rows.set(item.key,item);
          entry.pages++;entry.totalPages=read.totalPages;entry.count=rows.size;entry.readAt=read.readAt;entry.unreadable+=read.unreadable;entry.stale=entry.stale||!!read.stale;
          page=read.nextPage;if(page===null)entry.state="ready";else if(entry.pages>=pageLimit)entry.state="paused";emit();if(entry.state==="paused")break;
        }
        if(page!==null&&entry.state!=="paused"&&!signal?.aborted)throw new Error("GitHub issue loading reached its page limit. Available rows are shown; the read is incomplete.");
      }catch(error){
        if(signal?.aborted)return;
        const statusCode=typeof error==="object"&&error!==null&&"status" in error?error.status:undefined;
        if(statusCode===401||statusCode===403){rows.clear();entry.count=0;}
        entry.state="error";entry.message=error instanceof Error?error.message:"Could not load this organization's issues.";emit();
      }
    }
  }));
  return emit();
}
