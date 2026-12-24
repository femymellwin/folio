import {workspaceSourceEnabled} from "@/lib/workspace-sources";
import { cookies } from "next/headers";
import { findSession } from "@/lib/accounts";
import { GitHubError, githubConnections } from "@/lib/github";
import { githubBoard, githubProjects, githubIssues, githubIssuePage, githubProjectPage } from "@/lib/github-cache";
import { mapConcurrent } from "@/lib/ado-discovery";
import { SESSION_COOKIE } from "@/lib/session";
export const dynamic="force-dynamic";
const json=(body:unknown,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
export async function GET(request:Request){
  const visitor=await findSession((await cookies()).get(SESSION_COOKIE)?.value??"");
  if(!visitor||visitor.kind!=="account")return json({error:"Sign in to read GitHub."},401);
  if(!workspaceSourceEnabled(visitor.account.workspaceSources,"github"))return json({error:"GitHub is turned off in Workspace sources."},403);
  if(!visitor.github)return json({error:"Connect GitHub Enterprise Cloud in Connections."},401);
  const params=new URL(request.url).searchParams,fresh=params.get("fresh")==="1",org=params.get("org")?.trim().toLowerCase(),all=githubConnections(visitor.github),keys=org&&org!=="all"?all.filter(key=>key.org===org):all;
  if(!keys.length)return json({error:"This organization is not connected to your account."},403);
  try{
    const action=params.get("action");
    const issueState=params.get("state")??"open";if(!["open","closed","all"].includes(issueState))return json({error:"Choose open, closed or all issue states."},400);
    if(action==="issues-page"){
      const page=Number(params.get("page")??"1");if(!Number.isSafeInteger(page)||page<1||page>5000)return json({error:"Choose a valid issue page."},400);
      if(keys.length!==1)return json({error:"Choose the organization for this issue page."},400);
      const read=await githubIssuePage(visitor.account.id,keys[0],page,fresh,issueState as "open"|"closed"|"all");return json({...read.value,readAt:read.fetchedAt,stale:read.stale});
    }
    if(action==="project"||action==="project-page"){
      const number=Number(params.get("number"));if(!Number.isSafeInteger(number)||number<1)return json({error:"Choose a valid project."},400);
      if(keys.length!==1)return json({error:"Choose the organization that owns this project."},400);
      if(action==="project-page"){const read=await githubProjectPage(visitor.account.id,keys[0],number,params.get("cursor"),fresh);return json({...read.value,readAt:read.fetchedAt,stale:read.stale});}
      const read=await githubBoard(visitor.account.id,keys[0],number,fresh);return json({...read.value,readAt:read.fetchedAt,stale:read.stale});
    }
    if(action!=="projects"&&action!=="issues")return json({error:"Choose projects, project or issues."},400);
    const reads=await mapConcurrent(keys,3,async key=>{
      if(action==="projects"){const read=await githubProjects(visitor.account.id,key,fresh);return {...read,value:{projects:read.value.projects,issues:[],warnings:read.value.warnings,unavailable:read.value.unavailable}};}
      const read=await githubIssues(visitor.account.id,key,fresh,issueState as "open"|"closed"|"all");return {...read,value:{projects:[],issues:read.value.items,warnings:[],unavailable:0}};
    });
    const status=reads.map((read,index)=>({org:keys[index].org,state:read.status==="rejected"?"error":read.value.stale?"stale":read.value.value.unavailable?"limited":"ready",readAt:read.status==="fulfilled"?read.value.fetchedAt:null,message:read.status==="rejected"?(read.reason instanceof GitHubError?read.reason.message:"Could not read this organization."):read.value.value.warnings.join(" ")}));
    if(reads.every(read=>read.status==="rejected")){const failure=reads.find(read=>read.status==="rejected");return json({error:status.map(entry=>entry.org+": "+entry.message).join(" · "),status},failure?.status==="rejected"&&failure.reason instanceof GitHubError&&failure.reason.status>=400?failure.reason.status:502);}
    const common={status,organizations:all.map(key=>key.org),readAt:status.flatMap(entry=>entry.readAt?[entry.readAt]:[]).sort().at(-1),stale:status.some(entry=>entry.state==="stale"),complete:status.every(entry=>entry.state==="ready")};
    if(action==="projects")return json({...common,projects:reads.flatMap(read=>read.status==="fulfilled"?read.value.value.projects:[])});
    const items=reads.flatMap(read=>read.status==="fulfilled"?read.value.value.issues:[]);
    return json({...common,issues:[...new Map(items.map(item=>[item.key,item])).values()]});
  }catch(error){return json({error:error instanceof GitHubError?error.message:"GitHub could not be read just now."},error instanceof GitHubError&&error.status>=400?error.status:502);}
}
const readOnly=()=>json({error:"Folio only reads GitHub data.",code:"READ_ONLY"},403);
export const POST=readOnly,PUT=readOnly,PATCH=readOnly,DELETE=readOnly;
