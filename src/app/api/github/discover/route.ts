import { cookies } from "next/headers";
import { findSession } from "@/lib/accounts";
import { GitHubClient,GitHubError,githubConnections,githubOrganizationNames } from "@/lib/github";
import { githubConnectionToken } from "@/lib/github-connection-input";
import { guardMutation } from "@/lib/service-security";
import { SESSION_COOKIE } from "@/lib/session";
export const dynamic="force-dynamic";
const json=(body:unknown,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
export async function POST(request:Request){
  const session=await findSession((await cookies()).get(SESSION_COOKIE)?.value??""),visitor=session?.kind==="account"?session:null;
  const rejected=guardMutation(request,"discover-github",visitor?.account.email);if(rejected)return rejected;
  if(!visitor)return json({error:"Sign in to discover GitHub organizations."},401);
  const input=await request.json().catch(()=>null);if(!input||typeof input!=="object")return json({error:"Enter a GitHub token."},400);
  try{const token=githubConnectionToken(input,visitor.github),hints=githubOrganizationNames(input.orgs??input.org);if(visitor.github)hints.push(...githubConnections(visitor.github).map(key=>key.org));return json(await new GitHubClient({token,org:"",user:""}).discover(hints));}
  catch(error){return json({error:error instanceof GitHubError?error.message:"Could not discover organizations just now."},error instanceof GitHubError&&error.status>=400?error.status:502);}
}
