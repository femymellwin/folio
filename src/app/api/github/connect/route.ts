import { cookies } from "next/headers";
import { clearGitHubKey, findSession, saveGitHubConnections } from "@/lib/accounts";
import { GitHubClient, GitHubError, githubConnections, githubOrganizationNames } from "@/lib/github";
import { githubConnectionToken } from "@/lib/github-connection-input";
import { mapConcurrent } from "@/lib/ado-discovery";
import { auditConnection, guardMutation } from "@/lib/service-security";
import { SESSION_COOKIE } from "@/lib/session";
export const dynamic="force-dynamic";
const json=(body:unknown,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
async function account(){const visitor=await findSession((await cookies()).get(SESSION_COOKIE)?.value??"");return visitor?.kind==="account"?visitor:null;}
export async function POST(request:Request){
  const visitor=await account(),rejected=guardMutation(request,"connect-github",visitor?.account.email);if(rejected)return rejected;
  if(!visitor)return json({error:"Sign in before connecting GitHub."},401);
  const input=await request.json().catch(()=>null);if(!input||typeof input!=="object")return json({error:"Enter an organization and a token."},400);
  try{
    const token=githubConnectionToken(input,visitor.github);let orgs=githubOrganizationNames(input.orgs??input.org);
    if(!orgs.length){const discovery=await new GitHubClient({token,org:"",user:""}).discover(visitor.github?githubConnections(visitor.github).map(key=>key.org):[]);orgs=discovery.organizations.filter(entry=>entry.state==="ready"||entry.state==="empty").map(entry=>entry.org);}
    if(!orgs.length)throw new GitHubError(400,"No organizations were discovered. Enter an organization name or project link; some fine-grained tokens do not expose memberships.");
    const results=await mapConcurrent(orgs,4,async org=>{const key={token,org,user:""};key.user=await new GitHubClient(key).verify();return key;});
    const connected=results.flatMap(result=>result.status==="fulfilled"?[result.value]:[]),skipped=results.flatMap((result,index)=>result.status==="rejected"?[{org:orgs[index],message:result.reason instanceof GitHubError?result.reason.message:"Could not verify this organization."}]:[]);
    if(!connected.length)throw new GitHubError(403,skipped.map(entry=>entry.org+": "+entry.message).join(" · "));
    await saveGitHubConnections(visitor.account.id,connected);auditConnection(visitor.account.id,"github",visitor.github?"add-token":"connect");return json({connected:connected.map(({org,user})=>({org,user})),skipped});
  }
  catch(error){return json({error:error instanceof GitHubError?error.message:"Could not save this GitHub connection."},error instanceof GitHubError&&error.status>=400?error.status:502);}
}
export async function DELETE(request:Request){
  const visitor=await account(),rejected=guardMutation(request,"connect-github",visitor?.account.email);if(rejected)return rejected;
  if(!visitor)return json({error:"Sign in again."},401);
  try{
    const input=await request.json().catch(()=>null),orgs=githubOrganizationNames(input?.org);if(orgs.length!==1)return json({error:"Choose one organization to disconnect."},400);
    await clearGitHubKey(visitor.account.id,orgs[0]);auditConnection(visitor.account.id,"github","disconnect");return json({ok:true});
  }catch(error){return json({error:error instanceof GitHubError?error.message:"Could not disconnect this organization."},error instanceof GitHubError?error.status:500);}
}
