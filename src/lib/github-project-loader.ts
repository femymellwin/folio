import type {GitHubProjectPage,GitHubProjectView} from "./github";
export type GitHubProjectRead=GitHubProjectView&{collected:number;totalCount:number;pages:number;complete:boolean;stale:boolean};
export type GitHubProjectState={data:GitHubProjectRead|null;loading:boolean;error:string};
export async function collectGitHubProjectPages(org:string,number:number,readPage:(cursor:string|null)=>Promise<GitHubProjectPage&{stale?:boolean}>,onProgress:(read:GitHubProjectState)=>void,signal?:AbortSignal,pageLimit=5000):Promise<GitHubProjectState>{
  let data:GitHubProjectRead|null=null,cursor:string|null=null;const cursors=new Set<string>(),ids=new Set<string>();
  function emit(loading:boolean,error=""){const state={data:data?{...data,items:[...data.items],columns:[...data.columns],warnings:[...data.warnings]}:null,loading,error};if(!signal?.aborted)onProgress(state);return state;}
  try{
    for(let page=0;page<5000&&!signal?.aborted;page++){
      const read=await readPage(cursor);if(signal?.aborted)break;
      if(read.project.org!==org||read.project.number!==number)throw new Error("GitHub returned the wrong project. Retry the read.");
      data??={...read,items:[],columns:[],restricted:0,archived:0,warnings:[],collected:0,totalCount:read.totalCount,pages:0,complete:false,stale:false};
      for(const item of read.items){const id=item.github?.itemId??item.id;if(ids.has(id))throw new Error("GitHub changed item order during pagination. Retry to collect a consistent board.");ids.add(id);data.items.push(item);}
      data.restricted+=read.restricted;data.archived+=read.archived;data.collected+=read.items.length+read.restricted;data.totalCount=read.totalCount;data.pages++;data.readAt=read.readAt;data.stale=data.stale||!!read.stale;
      data.columns=[...new Map([...data.columns,...read.columns].map(column=>[column.name,column])).values()];data.warnings=[...new Set([...data.warnings,...read.warnings])];
      if(read.nextCursor===null){if(data.collected!==read.totalCount)throw new Error("The collected GitHub item count does not match the project total. Available rows are shown; retry to complete the read.");data.complete=true;return emit(false);}
      if(!read.nextCursor||cursors.has(read.nextCursor)||read.nextCursor===cursor)throw new Error("GitHub project pagination did not advance. Available rows are shown; retry the read.");
      cursors.add(read.nextCursor);cursor=read.nextCursor;if(data.pages>=pageLimit)return emit(false);emit(true);
    }
    if(signal?.aborted)return {data,loading:true,error:""};
    throw new Error("The GitHub project read reached its page limit. Available rows are shown; the read is incomplete.");
  }catch(error){
    const status=typeof error==="object"&&error!==null&&"status" in error?error.status:undefined;
    if(status===401||status===403)data=null;
    return emit(false,error instanceof Error?error.message:"Could not load this project.");
  }
}
