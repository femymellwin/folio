import https from "node:https";
import { jiraAgent as verifiedAgent, jiraTlsAgent } from "./jira-tls.ts";
import { mapConcurrent } from "./ado-discovery.ts";
import type { WorkItem } from "./types";

type Raw = Record<string,unknown>;
const record=(value:unknown):Raw=>value&&typeof value==="object"&&!Array.isArray(value)?value as Raw:{};
const list=(value:unknown):Raw[]=>Array.isArray(value)?value.map(record):[];
const text=(value:unknown):string=>typeof value==="string"?value:typeof value==="number"?String(value):"";
const nullableDate=(value:unknown)=>typeof value==="string"&&Number.isFinite(Date.parse(value))?value:null;
export type GitHubCredential={token:string;org:string;user:string};
export type GitHubKey=GitHubCredential&{extra?:GitHubCredential[]};
export function githubConnections(key:GitHubKey):GitHubCredential[]{return [...new Map([key,...(key.extra??[])].map(({token,org,user})=>[org.toLowerCase(),{token,org:org.toLowerCase(),user}])).values()];}
export type GitHubOrganization={org:string;state:"ready"|"empty"|"denied"|"unavailable";projectCount:number|null;message:string};
export type GitHubProject={org:string;number:number;title:string;description:string;closed:boolean;url:string;updated:string;itemCount?:number};
export type GitHubCatalog={projects:GitHubProject[];unavailable:number;warnings:string[]};
export type GitHubIssuePage={org:string;page:number;items:WorkItem[];nextPage:number|null;totalPages:number;unreadable:number;readAt:string};
export type GitHubIssueState="open"|"closed"|"all";
export type GitHubProjectView={project:GitHubProject;items:WorkItem[];columns:{name:string;statusIds:string[]}[];restricted:number;archived:number;warnings:string[];readAt:string};
export type GitHubProjectPage=GitHubProjectView&{nextCursor:string|null;totalCount:number};
export class GitHubError extends Error { status:number;code?:string; constructor(status:number,message:string,code?:string){super(message);this.name="GitHubError";this.status=status;this.code=code;} }
/** Report only known network codes, never a raw error that could include headers. */
export function githubConnectionFailure(error:unknown):GitHubError {
  if(error instanceof GitHubError)return error;
  const codes=new Set<string>();let cause=error;
  for(let depth=0;depth<5&&cause&&typeof cause==="object";depth++){
    const value=cause as {code?:unknown;cause?:unknown};if(typeof value.code==="string")codes.add(value.code);cause=value.cause;
  }
  const certificate=["UNABLE_TO_GET_ISSUER_CERT","UNABLE_TO_GET_ISSUER_CERT_LOCALLY","UNABLE_TO_VERIFY_LEAF_SIGNATURE","DEPTH_ZERO_SELF_SIGNED_CERT","SELF_SIGNED_CERT_IN_CHAIN","CERT_HAS_EXPIRED","CERT_NOT_YET_VALID","ERR_TLS_CERT_ALTNAME_INVALID"].find(code=>codes.has(code));
  const network=["EPERM","EACCES","ENOTFOUND","EAI_AGAIN","ECONNRESET","EPIPE","ECONNREFUSED","ETIMEDOUT","EHOSTUNREACH","ENETUNREACH"].find(code=>codes.has(code));
  const code=certificate??network??"NETWORK_ERROR";
  const message=certificate?"Folio's server could not verify GitHub's certificate. Check the server's trusted CA configuration.":network==="EPERM"||network==="EACCES"?"Folio's server is blocked from connecting to GitHub. Check its network or firewall permissions.":network==="ENOTFOUND"||network==="EAI_AGAIN"?"Folio's server could not resolve api.github.com. Check the server's DNS and network connection.":network==="ECONNRESET"||network==="EPIPE"?"The connection between Folio's server and GitHub was interrupted. Please retry.":network==="ETIMEDOUT"?"GitHub did not respond before the connection timed out. Please retry.":"Folio's server could not connect to GitHub. Check the server's network connection.";
  return new GitHubError(0,`${message} (${code})`,code);
}
const TRANSIENT_CONNECTION_CODES=new Set(["ECONNRESET","EPIPE","EAI_AGAIN","ETIMEDOUT"]);
/** One retry for a temporary read failure. Auth, permissions and TLS failures fail immediately. */
export async function retryGitHubRead<T>(read:(attempt:number)=>Promise<T>,pause:(ms:number)=>Promise<unknown>=ms=>new Promise(resolve=>setTimeout(resolve,ms))):Promise<T>{
  for(let attempt=0;;attempt++){
    try{return await read(attempt);}
    catch(error){
      const failure=githubConnectionFailure(error);
      if(attempt!==0||!failure.code||!TRANSIENT_CONNECTION_CODES.has(failure.code))throw failure;
      console.warn(`[folio] GitHub read interrupted (${failure.code}); retrying once with a new connection.`);
      await pause(350);
    }
  }
}
export function githubOrg(value:unknown) {
  const org=typeof value==="string"?value.trim().toLowerCase():"";
  if(!/^[a-z0-9](?:[a-z0-9-]{0,98}[a-z0-9])?$/.test(org))throw new GitHubError(400,"Enter the GitHub organization name, without a URL.");
  return org;
}
export function githubToken(value:unknown):string {
  const token=typeof value==="string"?value.trim():"";
  if(token.length<10||token.length>4096||/\s/.test(token))throw new GitHubError(400,"Enter a complete GitHub personal access token.");
  return token;
}
export function githubOrganizationNames(value:unknown):string[] {
  const entries=Array.isArray(value)?value:typeof value==="string"?value.split(/[\s,;]+/):[];
  if(entries.length>200)throw new GitHubError(400,"Add at most 200 organization names at a time.");
  return [...new Set(entries.filter(entry=>entry!=="").map(entry=>{
    if(typeof entry!=="string")throw new GitHubError(400,"Enter organization names or github.com project links.");
    if(/^https?:/i.test(entry)){
      let url:URL;try{url=new URL(entry);}catch{throw new GitHubError(400,"Enter a valid github.com organization link.");}
      if(url.protocol!=="https:"||url.hostname!=="github.com"||url.username||url.password||url.port)throw new GitHubError(400,"Only github.com organization links are supported.");
      const parts=url.pathname.split("/").filter(Boolean);return githubOrg(parts[0]==="orgs"?parts[1]:parts[0]);
    }
    return githubOrg(entry);
  }))];
}
export function parseGitHubCredentials(input:{org?:unknown;token?:unknown}):GitHubKey {
  const org=githubOrg(input.org),token=githubToken(input.token);
  return {org,token,user:""};
}
const ISSUE_FRAGMENT=`id number title body state url createdAt updatedAt closedAt repository{name owner{login}} assignees(first:100){nodes{login}} labels(first:100){nodes{name}} milestone{dueOn}`;
/** This exact, fixed query is the only POST permitted by the transport. */
export const GITHUB_PROJECT_QUERY=`query FolioProject($owner:String!,$number:Int!,$cursor:String){organization(login:$owner){projectV2(number:$number){number title shortDescription url closed updatedAt fields(first:100){pageInfo{hasNextPage} nodes{...on ProjectV2SingleSelectField{name options{name}}}} items(first:50,after:$cursor,archivedStates:[ARCHIVED,NOT_ARCHIVED]){totalCount pageInfo{hasNextPage endCursor} nodes{id isArchived createdAt updatedAt fieldValues(first:100){pageInfo{hasNextPage} nodes{...on ProjectV2ItemFieldSingleSelectValue{name field{...on ProjectV2FieldCommon{name}}} ...on ProjectV2ItemFieldTextValue{text field{...on ProjectV2FieldCommon{name}}} ...on ProjectV2ItemFieldNumberValue{number field{...on ProjectV2FieldCommon{name}}} ...on ProjectV2ItemFieldDateValue{date field{...on ProjectV2FieldCommon{name}}} ...on ProjectV2ItemFieldIterationValue{title startDate duration field{...on ProjectV2FieldCommon{name}}}}} content{__typename ...on Issue{${ISSUE_FRAGMENT} issueType{name} subIssuesSummary{total completed percentCompleted}} ...on PullRequest{${ISSUE_FRAGMENT}} ...on DraftIssue{id title body createdAt updatedAt assignees(first:100){nodes{login}}}}}}}}}`;
export const GITHUB_PROJECTS_QUERY=`query FolioProjects($owner:String!,$cursor:String){organization(login:$owner){projectsV2(first:50,after:$cursor){totalCount pageInfo{hasNextPage endCursor} nodes{number title shortDescription url closed updatedAt items(first:1,archivedStates:[ARCHIVED,NOT_ARCHIVED]){totalCount}}}}}`;
const READ_QUERIES=new Set([GITHUB_PROJECT_QUERY,GITHUB_PROJECTS_QUERY]);
function graphErrors(value:Raw){
  const errors=list(value.errors);if(!errors.length)return;
  const types=errors.map(error=>text(error.type)||text(record(error.extensions).code));
  if(types.some(type=>/RATE_LIMIT/i.test(type)))throw new GitHubError(429,"GitHub's API rate limit was reached. Retry after it resets.");
  const denied=types.some(type=>/FORBIDDEN|NOT_FOUND|UNAUTHORIZED/i.test(type))||errors.some(error=>/permission|access|denied|forbidden|not found/i.test(text(error.message)));
  throw new GitHubError(denied?403:502,denied?"GitHub could not read this organization or project. Review token read permissions and enterprise SSO authorization.":"GitHub could not complete this read. Try again shortly.");
}
export function assertGitHubRead(path:string,method="GET",body?:unknown) {
  const url=new URL(path,"https://api.github.com");
  if(!path.startsWith("/")||path.startsWith("//")||url.origin!=="https://api.github.com"||url.hash)throw new GitHubError(400,"Invalid GitHub API destination.");
  if(method==="POST"&&url.pathname==="/graphql"&&READ_QUERIES.has(text(record(body).query)))return;
  if(method!=="GET"||body!==undefined)throw new GitHubError(403,"Folio only reads GitHub data.");
  if(!/^\/(?:user(?:\/(?:orgs|repos))?|organizations\/[1-9]\d*\/issues|orgs\/[a-z0-9-]+\/(?:issues|projectsV2(?:\/[1-9]\d*)?))$/.test(url.pathname))throw new GitHubError(400,"Unsupported GitHub read.");
}
type HttpResult={body:unknown;link:string};
export type GitHubHttp=(path:string,method?:string,body?:unknown)=>Promise<HttpResult>;
export function githubTransport(token:string):GitHubHttp {
  return (path,method="GET",body)=>{
    assertGitHubRead(path,method,body);
    const payload=body===undefined?undefined:JSON.stringify(body);
    return retryGitHubRead(async attempt=>{
      // A retry must not reuse an interrupted pooled socket. Keep the same verified trust roots.
      const agent=attempt?jiraTlsAgent():verifiedAgent;
      try{return await new Promise<HttpResult>((resolve,reject)=>{
      const fail=(error:unknown)=>reject(githubConnectionFailure(error));
      const request=https.request(new URL(path,"https://api.github.com"),{agent,method,headers:{Authorization:`Bearer ${token}`,Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2026-03-10","User-Agent":"Folio-read-only",...(payload?{"Content-Type":"application/json","Content-Length":Buffer.byteLength(payload)}:{})}},response=>{
        const chunks:Buffer[]=[];let size=0;
        response.on("error",fail);
        response.on("aborted",()=>fail({code:"ECONNRESET"}));
        response.on("data",chunk=>{size+=chunk.length;if(size>16*1024*1024){request.destroy(new GitHubError(502,"GitHub returned a response too large to read safely."));return;}chunks.push(Buffer.from(chunk));});
        response.on("end",()=>{
          const status=response.statusCode??502;
          if(status<200||status>=300){const rate=status===429||(status===403&&response.headers["x-ratelimit-remaining"]==="0");reject(new GitHubError(rate?429:status,rate?"GitHub's API rate limit was reached. Retry after it resets.":status===401?"GitHub rejected this token. Replace it in Connections.":status===403?"GitHub denied this read. Review token permissions and your enterprise SSO authorization.":status===404?"This organization or project was not found, or is not readable by your token.":"GitHub could not complete the read. Try again shortly."));return;}
          try{resolve({body:JSON.parse(Buffer.concat(chunks).toString("utf8")),link:text(response.headers.link)});}catch{reject(new GitHubError(502,"GitHub returned an unreadable response."));}
        });
      });
      request.setTimeout(25_000,()=>request.destroy(new GitHubError(408,"GitHub took too long to respond. Try again. (ETIMEDOUT)","ETIMEDOUT")));
      request.on("error",fail);
      if(payload)request.write(payload);request.end();
      });}finally{if(attempt)agent.destroy();}
    }).catch(error=>{const failure=githubConnectionFailure(error);if(failure.status===0||failure.status===408)console.warn("[folio] GitHub connection failed:",failure.message);throw failure;});
  };
}
export class GitHubClient {
  readonly key:GitHubKey;private http:GitHubHttp;
  constructor(key:GitHubKey,http:GitHubHttp=githubTransport(key.token)){this.key=key;this.http=http;}
  async all(path:string) {
    const initial=new URL(path,"https://api.github.com"),seen=new Set<string>(),rows:Raw[]=[];let next=initial,canonical=initial.pathname;
    for(let page=0;page<5000;page++){
      if(page===1&&/^\/orgs\/[^/]+\/issues$/.test(initial.pathname)&&/^\/organizations\/[1-9]\d*\/issues$/.test(next.pathname))canonical=next.pathname;
      if(next.origin!==initial.origin||next.username||next.password||next.hash||next.pathname!==canonical||seen.has(next.href))throw new GitHubError(502,"GitHub returned an invalid pagination link. The read was not completed.");
      seen.add(next.href);const response=await this.http(next.pathname+next.search);if(!Array.isArray(response.body))throw new GitHubError(502,"GitHub returned an unexpected list response.");rows.push(...list(response.body));
      const match=response.link.match(/<([^>]+)>\s*;\s*rel="next"/);if(!match)return rows;
      next=new URL(match[1],initial);
    }
    throw new GitHubError(502,"The GitHub read exceeded its page limit. No complete result is available.");
  }
  async verify(){const profile=record((await this.http("/user")).body);if(!text(profile.login))throw new GitHubError(401,"GitHub did not return a signed-in user.");await this.http(`/orgs/${githubOrg(this.key.org)}/projectsV2?per_page=1`);return text(profile.login);}
  async projects():Promise<GitHubProject[]>{return (await this.projectCatalog()).projects;}
  async projectCatalog():Promise<GitHubCatalog>{
    const rows:GitHubProject[]=[],seen=new Set<string>(),numbers=new Set<number>();let cursor:string|null=null,collected=0,missing=0;
    for(let page=0;page<5000;page++){
      const response=record((await this.http("/graphql","POST",{query:GITHUB_PROJECTS_QUERY,variables:{owner:githubOrg(this.key.org),cursor}})).body);graphErrors(response);
      const organization=record(record(response.data).organization);if(!organization.projectsV2)throw new GitHubError(404,"This GitHub organization's projects are unavailable to your token.");
      const connection=record(organization.projectsV2);
      for(const project of list(connection.nodes)){
        collected++;const number=Number(project.number);
        if(!Number.isSafeInteger(number)||number<1||!text(project.title)){missing++;continue;}
        if(numbers.has(number))throw new GitHubError(502,"GitHub repeated a project during pagination. Retry the catalog read.");numbers.add(number);
        rows.push({org:this.key.org,number,title:text(project.title),description:text(project.shortDescription),closed:!!project.closed,url:githubProjectUrl(this.key.org,number),updated:text(project.updatedAt),itemCount:typeof record(project.items).totalCount==="number"?Number(record(project.items).totalCount):undefined});
      }
      const info=record(connection.pageInfo);if(!info.hasNextPage){
        if(typeof connection.totalCount==="number"&&connection.totalCount!==collected)throw new GitHubError(502,"The collected GitHub project count does not match the catalog total. Retry the read.");
        const warnings:string[]=[];let recovered=0;
        if(missing){
          try{for(const project of await this.all(`/orgs/${githubOrg(this.key.org)}/projectsV2?per_page=100`)){
            const number=Number(project.number);if(!Number.isSafeInteger(number)||number<1||!text(project.title)||numbers.has(number))continue;
            numbers.add(number);recovered++;rows.push({org:this.key.org,number,title:text(project.title),description:text(project.short_description)||text(project.description),closed:project.state==="closed"||!!project.closed_at,url:githubProjectUrl(this.key.org,number),updated:text(project.updated_at)});
          }}catch{warnings.push("Some project metadata could not be recovered through GitHub's REST API.");}
          if(recovered)warnings.push(`${recovered} project entries were recovered through REST; GitHub did not provide their item counts.`);
          if(missing>recovered)warnings.push(`${missing-recovered} project entries returned no readable metadata and cannot be displayed.`);
        }
        return {projects:rows,unavailable:Math.max(0,missing-recovered),warnings};
      }
      const next=text(info.endCursor);if(!next||seen.has(next))throw new GitHubError(502,"GitHub project discovery pagination did not advance.");seen.add(next);cursor=next;
    }
    throw new GitHubError(502,"GitHub project discovery exceeded its page limit.");
  }
  async discover(hints:string[]=[]){
    const profile=record((await this.http("/user")).body),user=text(profile.login);if(!user)throw new GitHubError(401,"GitHub did not return a signed-in user.");
    const names=new Set(githubOrganizationNames(hints)),warnings:string[]=[];
    const candidates=await Promise.allSettled([this.all("/user/orgs?per_page=100"),this.all("/user/repos?affiliation=owner,collaborator,organization_member&per_page=100&sort=updated")]);
    if(candidates[0].status==="fulfilled"){for(const row of candidates[0].value)if(row.login)names.add(githubOrg(row.login));}
    else warnings.push("Organization membership discovery is unavailable for this token. You can enter organization names manually.");
    if(candidates[1].status==="fulfilled")for(const row of candidates[1].value){const owner=record(row.owner);if(text(owner.type).toLowerCase()==="organization"&&owner.login)names.add(githubOrg(owner.login));}
    if(!names.size)warnings.push("This token did not expose organization memberships or repository owners. Fine-grained tokens can require an explicit organization name.");
    const sorted=[...names].sort(),reads=await mapConcurrent(sorted,4,async org=>{const projects=await new GitHubClient({...this.key,org},this.http).projects();return {org,state:projects.length?"ready" as const:"empty" as const,projectCount:projects.length,message:projects.length?"Projects are readable":"No readable projects were returned; private project access may require organization approval."};});
    const organizations:GitHubOrganization[]=reads.map((read,index)=>read.status==="fulfilled"?read.value:{org:sorted[index],state:read.reason?.status===403||read.reason?.status===404?"denied":"unavailable",projectCount:null,message:read.reason instanceof GitHubError?read.reason.message:"Could not read this organization."});
    return {user,organizations,warnings};
  }
  async organizationIssues(state:GitHubIssueState="open"){
    const rows=await this.all(`/orgs/${githubOrg(this.key.org)}/issues?per_page=100&filter=all&state=${state}&sort=updated`);
    const items=[...new Map(rows.flatMap(row=>{const item=mapGitHubIssue(row,this.key.org);return item?[[item.key,item] as const]:[];})).values()];
    return {org:this.key.org,items,complete:true,readAt:new Date().toISOString()};
  }
  async issuePage(page=1,state:GitHubIssueState="open"):Promise<GitHubIssuePage>{
    if(!Number.isSafeInteger(page)||page<1||page>5000)throw new GitHubError(400,"Choose a valid GitHub issue page.");
    const org=githubOrg(this.key.org),response=await this.http(`/orgs/${org}/issues?per_page=100&filter=all&state=${state}&sort=updated&page=${page}`);
    if(!Array.isArray(response.body))throw new GitHubError(502,"GitHub returned an unexpected issue page.");
    const links=new Map([...response.link.matchAll(/<([^>]+)>\s*;\s*rel="([^"]+)"/g)].map(match=>[match[2],match[1]]));
    function linkedPage(relation:string){
      const link=links.get(relation);if(!link)return null;
      let url:URL;try{url=new URL(link);}catch{throw new GitHubError(502,"GitHub returned an invalid issue pagination link.");}
      const number=Number(url.searchParams.get("page"));
      if(url.origin!=="https://api.github.com"||url.username||url.password||url.hash||!(url.pathname===`/orgs/${org}/issues`||/^\/organizations\/[1-9]\d*\/issues$/.test(url.pathname))||!Number.isSafeInteger(number)||number<1||number>5000||url.searchParams.get("filter")!=="all"||url.searchParams.get("state")!==state||url.searchParams.get("sort")!=="updated"||url.searchParams.get("per_page")!=="100")throw new GitHubError(502,"GitHub returned an invalid issue pagination link.");
      return number;
    }
    const nextPage=linkedPage("next"),last=linkedPage("last");
    if(nextPage!==null&&nextPage!==page+1||last!==null&&last<page)throw new GitHubError(502,"GitHub issue pagination did not advance consistently.");
    const rows=list(response.body),items=rows.flatMap(row=>{const item=mapGitHubIssue(row,org);return item?[item]:[];});
    return {org,page,items,nextPage,totalPages:last??nextPage??page,unreadable:rows.length-items.length,readAt:new Date().toISOString()};
  }
  async personal(includeClosed=false){
    const root=`/orgs/${githubOrg(this.key.org)}/issues?per_page=100&sort=updated`,since=new Date(Date.now()-14*86400000).toISOString();
    const [issues,waiting,watching,closed]=await Promise.all([this.all(root+"&filter=assigned&state=open"),this.all(root+"&filter=created&state=open"),this.all(root+"&filter=subscribed&state=open"),includeClosed?this.all(root+"&filter=assigned&state=closed&since="+encodeURIComponent(since)):Promise.resolve([])]);
    const map=(rows:Raw[])=>rows.flatMap(row=>{const item=mapGitHubIssue(row,this.key.org);return item?[item]:[];});
    const open=map(issues),reported=map(waiting),watched=map(watching),shipped=map(closed).filter(item=>!!item.resolved&&item.resolved>=since);
    return {issues:open,waiting:reported,watching:watched,shipped,library:[...new Map([...open,...reported,...watched,...shipped].map(item=>[item.key,item])).values()]};
  }
  async projectPage(number:number,cursor:string|null=null):Promise<GitHubProjectPage>{
    if(!Number.isSafeInteger(number)||number<1)throw new GitHubError(400,"Choose a valid GitHub project.");
    if(cursor!==null&&(typeof cursor!=="string"||!cursor||cursor.length>1024||/[\x00-\x1f]/.test(cursor)))throw new GitHubError(400,"Choose a valid project page cursor.");
    const response=record((await this.http("/graphql","POST",{query:GITHUB_PROJECT_QUERY,variables:{owner:githubOrg(this.key.org),number,cursor}})).body);graphErrors(response);
    const project=record(record(record(response.data).organization).projectV2);if(!project.title)throw new GitHubError(404,"This GitHub project is unavailable to your token.");
    const warnings=new Set<string>(),items:WorkItem[]=[];let restricted=0,archived=0;
    if(record(record(project.fields).pageInfo).hasNextPage)warnings.add("The project has more than 100 fields; additional field definitions are not included.");
    const connection=record(project.items);
    for(const raw of list(connection.nodes)){
      if(!raw.content){restricted++;continue;}
      if(raw.isArchived)archived++;
      if(record(record(raw.fieldValues).pageInfo).hasNextPage)warnings.add("Some items have more than 100 field values; additional values are not included.");
      const item=mapGitHubProjectItem(raw,this.key.org,number);
      if(item){item.projectName=text(project.title);items.push(item);}else{restricted++;warnings.add("Some items returned no readable title or content.");}
    }
    const info=record(connection.pageInfo),nextCursor=info.hasNextPage?text(info.endCursor):null;
    if(info.hasNextPage&&(!nextCursor||nextCursor===cursor))throw new GitHubError(502,"GitHub project pagination did not advance. The read was not completed.");
    const statusField=list(record(project.fields).nodes).find(field=>text(field.name).toLowerCase()==="status");
    const names=[...new Set([...list(statusField?.options).map(option=>text(option.name)),...items.map(item=>item.status)])];
    return {project:{org:this.key.org,number,title:text(project.title),description:text(project.shortDescription),closed:!!project.closed,url:githubProjectUrl(this.key.org,number),updated:text(project.updatedAt)},items,columns:names.map(name=>({name,statusIds:[name]})),restricted,archived,warnings:[...warnings],readAt:new Date().toISOString(),nextCursor,totalCount:typeof connection.totalCount==="number"?connection.totalCount:items.length+restricted};
  }
  async project(number:number):Promise<GitHubProjectView>{
    const items:WorkItem[]=[],ids=new Set<string>(),cursors=new Set<string>(),warnings=new Set<string>(),columns=new Map<string,{name:string;statusIds:string[]}>();
    let cursor:string|null=null,restricted=0,archived=0;
    for(let guard=0;guard<5000;guard++){
      const read=await this.projectPage(number,cursor);restricted+=read.restricted;archived+=read.archived;
      for(const item of read.items){const id=item.github?.itemId??item.id;if(ids.has(id))throw new GitHubError(502,"GitHub changed item order during pagination. Retry to collect a consistent board.");ids.add(id);items.push(item);}
      for(const warning of read.warnings)warnings.add(warning);for(const column of read.columns)columns.set(column.name,column);
      if(!read.nextCursor){if(read.totalCount!==items.length+restricted)throw new GitHubError(502,"The collected GitHub item count does not match the project total. Retry the read.");return {project:read.project,items,columns:[...columns.values()],restricted,archived,warnings:[...warnings],readAt:read.readAt};}
      if(cursors.has(read.nextCursor))throw new GitHubError(502,"GitHub project pagination did not advance. The read was not completed.");cursors.add(read.nextCursor);cursor=read.nextCursor;
    }
    throw new GitHubError(502,"The GitHub project exceeded its page limit. No complete result is available.");
  }
}
export function githubProjectUrl(org:string,number:number){return `https://github.com/orgs/${encodeURIComponent(githubOrg(org))}/projects/${number}`;}
function work(input:{id:string;number:number;owner:string;repo:string;kind:"issue"|"pull"|"draft";title:string;body:string;state:string;created:string;updated:string;closed:string|null;assignees:string[];labels:string[];due:string|null}):WorkItem {
  const assignees=[...new Set(input.assignees.map(name=>name.trim()).filter(Boolean))];
  return {id:input.id,key:input.kind==="draft"?"Draft "+input.id:`${input.owner}/${input.repo}#${input.number}`,source:"github",github:{owner:input.owner,repo:input.repo,number:input.number,kind:input.kind},summary:input.title,description:input.body,descriptionComplete:true,status:input.state==="closed"||input.state==="CLOSED"||input.state==="MERGED"?"Closed":"Open",statusCategory:/closed|merged/i.test(input.state)?"done":"new",priority:"Not set",type:input.kind==="pull"?"Pull request":input.kind==="draft"?"Draft":"Issue",projectKey:input.repo,projectName:input.repo||"Project draft",assignee:assignees.join(", ")||null,assignees,reporter:null,labels:input.labels,created:input.created,updated:input.updated,due:input.due,resolved:input.closed,inSprint:false,parentKey:null,components:[],versions:[],resolution:input.closed?"Closed":null};
}
export function mapGitHubIssue(row:Raw,org:string):WorkItem|null {
  let url:URL;try{url=new URL(text(row.html_url));}catch{return null;}const match=url.pathname.match(/^\/([^/]+)\/([^/]+)\/(issues|pull)\/(\d+)$/);if(url.origin!=="https://github.com"||!match||match[1].toLowerCase()!==org.toLowerCase())return null;
  const item=work({id:text(row.id),owner:match[1],repo:match[2],number:Number(match[4]),kind:row.pull_request?"pull":"issue",title:text(row.title),body:text(row.body),state:text(row.state),created:text(row.created_at),updated:text(row.updated_at),closed:nullableDate(row.closed_at),assignees:list(row.assignees).map(user=>text(user.login)),labels:list(row.labels).map(label=>text(label.name)),due:nullableDate(record(row.milestone).due_on)?.slice(0,10)??null});
  item.reporter=text(record(row.user).login)||null;item.type=text(record(row.type).name)||item.type;return item;
}
export function mapGitHubProjectItem(row:Raw,org:string,number:number):WorkItem|null {
  const content=record(row.content),repository=record(content.repository);if(!content.title)return null;
  const draft=content.__typename==="DraftIssue",fields:Record<string,string>={};
  for(const field of list(record(row.fieldValues).nodes)){const name=text(record(field.field).name);if(name)fields[name]=text(field.name)||text(field.text)||text(field.date)||text(field.title)||text(field.number);}
  const owner=text(record(repository.owner).login)||org,repo=text(repository.name),state=text(content.state);
  const item=work({id:text(row.id),owner,repo,number:Number(content.number)||0,kind:draft?"draft":content.__typename==="PullRequest"?"pull":"issue",title:text(content.title),body:text(content.body),state,created:text(content.createdAt)||text(row.createdAt),updated:text(content.updatedAt)||text(row.updatedAt),closed:nullableDate(content.closedAt),assignees:list(record(content.assignees).nodes).map(user=>text(user.login)),labels:list(record(content.labels).nodes).map(label=>text(label.name)),due:nullableDate(fields["Due date"]||fields["Target date"]||record(content.milestone).dueOn)?.slice(0,10)??null});
  item.type=text(record(content.issueType).name)||item.type;
  const sub=record(content.subIssuesSummary);if(typeof sub.total==="number")fields["Sub-issues progress"]=`${Number(sub.completed)||0} / ${sub.total} (${Number(sub.percentCompleted)||0}%)`;
  const status=Object.entries(fields).find(([key])=>key.toLowerCase()==="status")?.[1];
  if(status){item.status=status;item.statusCategory=/done|complete|closed|shipped/i.test(status)?"done":/progress|review|doing|active/i.test(status)?"indeterminate":/todo|to do|backlog|ready/i.test(status)?"new":"undefined";item.statusId=status;}
  const estimate=Object.entries(fields).find(([name])=>/^(estimate|story points)$/i.test(name))?.[1];
  if(estimate!==undefined&&estimate!==""&&Number.isFinite(Number(estimate))&&Number(estimate)>=0)item.storyPoints=Number(estimate);
  item.inSprint=Object.entries(fields).some(([name,value])=>/^(sprint|iteration)$/i.test(name)&&!!value);
  item.priority=Object.entries(fields).find(([key])=>key.toLowerCase()==="priority")?.[1]||"Not set";
  item.projectKey=String(number);item.projectName="Project #"+number;
  item.github={...item.github!,projectNumber:number,itemId:text(row.id),fields:{...fields,...(row.isArchived?{Archived:"Yes"}:{})}};
  return item;
}
