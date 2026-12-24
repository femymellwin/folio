import { test } from "node:test";
import assert from "node:assert/strict";
import { GitHubClient,GitHubError,GITHUB_PROJECT_QUERY,GITHUB_PROJECTS_QUERY,assertGitHubRead,githubOrg,githubOrganizationNames,mapGitHubIssue,parseGitHubCredentials,type GitHubHttp } from "./github.ts";
import { githubConnectionToken } from "./github-connection-input.ts";
import { issueTargetUrl } from "./external-links.ts";
import { sourceIdentity,filterDashboard } from "./sources.ts";
import { sampleDashboard } from "./sample.ts";
const key={org:"acme",user:"sam",token:"test-token-never-live"};
const restIssue=(number:number,repo="web")=>({id:number,number,title:"Issue "+number,body:"Full description ".repeat(30),html_url:`https://github.com/acme/${repo}/issues/${number}`,state:"open",created_at:"2026-01-01T10:00:00Z",updated_at:"2026-01-02T10:00:00Z",assignees:[{login:"sam"}],labels:[{name:"blocked"}],user:{login:"author"}});
test("GitHub credentials and transport accept only the fixed read API",()=>{
  assert.equal(githubOrg(" Acme "),"acme");
  for(const org of ["https://github.com/acme","../acme","acme/org","",null])assert.throws(()=>githubOrg(org));
  assert.deepEqual(parseGitHubCredentials({org:"acme",token:" a-valid-token "}),{org:"acme",token:"a-valid-token",user:""});
  assert.throws(()=>parseGitHubCredentials({org:"acme",token:"token\nheader"}));
  assert.doesNotThrow(()=>assertGitHubRead("/orgs/acme/issues?per_page=100"));
  assert.doesNotThrow(()=>assertGitHubRead("/graphql","POST",{query:GITHUB_PROJECT_QUERY,variables:{owner:"acme",number:1}}));
  assert.doesNotThrow(()=>assertGitHubRead("/graphql","POST",{query:GITHUB_PROJECTS_QUERY,variables:{owner:"acme"}}));
  for(const method of ["POST","PUT","PATCH","DELETE"])assert.throws(()=>assertGitHubRead("/orgs/acme/issues",method));
  assert.throws(()=>assertGitHubRead("/graphql","POST",{query:"mutation { deleteProjectV2 { id } }"}));
  assert.throws(()=>assertGitHubRead("/user","GET",{}));
  for(const path of ["//attacker.test/user","https://attacker.test/user","/repos/acme/web/issues/1","/graphql"])assert.throws(()=>assertGitHubRead(path));
});
test("manual organization names accept project links and saved-token reuse stays org-bound",()=>{
  assert.deepEqual(githubOrganizationNames("Acme, https://github.com/orgs/example-org/projects/4 acme; https://github.com/another"),["acme","example-org","another"]);
  for(const name of ["https://attacker.test/acme","https://github.com@attacker.test/acme","https://github.com:444/acme","https://github.com/","../acme"])assert.throws(()=>githubOrganizationNames(name));
  assert.throws(()=>githubOrganizationNames(Array(201).fill("acme")));
  const keys={...key,extra:[{org:"other",user:"sam",token:"other-example-token"}]};
  assert.equal(githubConnectionToken({savedOrg:"other"},keys),"other-example-token");
  assert.equal(githubConnectionToken({token:"new-example-token",savedOrg:"acme"},keys),"new-example-token");
  assert.throws(()=>githubConnectionToken({savedOrg:"unconnected"},keys));assert.throws(()=>githubConnectionToken({}));
});
test("numeric organization pagination collects all team issues without changing resources",async()=>{
  let calls=0;
  const http:GitHubHttp=async path=>{calls++;const page=Number(new URL(path,"https://api.github.com").searchParams.get("page")??1);assert.ok(page===1?path.startsWith("/orgs/acme/issues"):path.startsWith("/organizations/123/issues"));return {body:[restIssue(page)],link:page<3?`<https://api.github.com/organizations/123/issues?per_page=100&filter=all&state=all&sort=updated&page=${page+1}>; rel="next"`:""};};
  const result=await new GitHubClient(key,http).organizationIssues();assert.equal(calls,3);assert.equal(result.items.length,3);assert.equal(result.complete,true);
  let page=0;await assert.rejects(()=>new GitHubClient(key,async()=>({body:[],link:`<https://api.github.com/organizations/${++page===1?123:456}/issues?page=${page+1}>; rel="next"`})).organizationIssues(),/pagination/);
});
test("issue-page reads return the first rows without waiting for later pages",async()=>{
  const calls:string[]=[];const http:GitHubHttp=async path=>{calls.push(path);return {body:[restIssue(1)],link:'<https://api.github.com/organizations/123/issues?per_page=100&filter=all&state=all&sort=updated&page=2>; rel="next", <https://api.github.com/organizations/123/issues?per_page=100&filter=all&state=all&sort=updated&page=39>; rel="last"'};};
  const read=await new GitHubClient(key,http).issuePage(1,"all");assert.equal(calls.length,1);assert.equal(read.items.length,1);assert.equal(read.nextPage,2);assert.equal(read.totalPages,39);assert.equal(read.unreadable,0);
});
test("issue-page links cannot skip pages, change the query or send tokens to another host",async()=>{
  for(const next of ['https://attacker.test/organizations/123/issues?per_page=100&filter=all&state=all&sort=updated&page=2','https://api.github.com/user?page=2','https://api.github.com/organizations/123/issues?per_page=100&filter=all&state=all&sort=updated&page=3','https://api.github.com/organizations/123/issues?per_page=100&filter=assigned&state=all&sort=updated&page=2']){
    await assert.rejects(()=>new GitHubClient(key,async()=>({body:[],link:`<${next}>; rel="next"`})).issuePage(),/pagination/);
  }
  for(const number of [0,-1,1.5,5001])await assert.rejects(()=>new GitHubClient(key,async()=>{throw new Error("Should not request");}).issuePage(number),/valid/);
});
test("organization discovery paginates memberships and repository owners and isolates denied orgs",async()=>{
  const paths:string[]=[];
  const http:GitHubHttp=async(path,_method,body)=>{
    paths.push(path);
    if(path==="/user")return {body:{login:"sam"},link:""};
    if(path.startsWith("/user/orgs"))return {body:[],link:""}; // Fine-grained tokens can return no memberships.
    if(path.startsWith("/user/repos")){const second=path.includes("page=2");return {body:second?[{owner:{login:"denied",type:"Organization"}}]:[{owner:{login:"acme",type:"Organization"}},{owner:{login:"sam",type:"User"}}],link:second?"":'<https://api.github.com/user/repos?per_page=100&page=2>; rel="next"'};}
    const {variables}=body as {variables:{owner:string}};if(variables.owner==="denied")throw new GitHubError(403,"Organization approval needed");
    return {body:{data:{organization:{projectsV2:{totalCount:0,nodes:[],pageInfo:{hasNextPage:false}}}}},link:""};
  };
  const result=await new GitHubClient(key,http).discover(["manual"]);
  assert.equal(result.user,"sam");assert.deepEqual(result.organizations.map(entry=>entry.org),["acme","denied","manual"]);
  assert.equal(result.organizations[1].state,"denied");assert.equal(result.organizations[0].state,"empty");assert.ok(paths.some(path=>path.includes("page=2")));
  assert.ok(!JSON.stringify(result).includes(key.token));
});
test("project catalog checks every page and recovers null GraphQL metadata through REST",async()=>{
  const http:GitHubHttp=async(path,_method,body)=>{
    if(path.startsWith("/orgs/acme/projectsV2"))return {body:[{number:7,title:"Recovered",state:"open"}],link:""};
    const cursor=(body as {variables:{cursor:string|null}}).variables.cursor;
    return {body:{data:{organization:{projectsV2:{totalCount:3,nodes:cursor?[{number:4,title:"Team work",items:{totalCount:763}}]:[{number:9,title:"Empty",items:{totalCount:0}},null],pageInfo:{hasNextPage:!cursor,endCursor:cursor?null:"next"}}}}},link:""};
  };
  const catalog=await new GitHubClient(key,http).projectCatalog();assert.equal(catalog.projects.length,3);assert.equal(catalog.unavailable,0);
  assert.equal(catalog.projects.find(project=>project.number===4)?.itemCount,763);assert.equal(catalog.projects.find(project=>project.number===7)?.itemCount,undefined);assert.ok(catalog.warnings[0].includes("recovered"));
  await assert.rejects(()=>new GitHubClient(key,async()=>({body:{data:{organization:{projectsV2:{totalCount:2,nodes:[],pageInfo:{hasNextPage:false}}}}},link:""})).projects(),/count/);
});
test("GitHub list pagination collects every page and rejects loops or foreign destinations",async()=>{
  const seen:string[]=[];
  const http:GitHubHttp=async path=>{seen.push(path);const page=Number(new URL(path,"https://api.github.com").searchParams.get("page")??1);return {body:[{id:page}],link:page<3?`<https://api.github.com/orgs/acme/projectsV2?per_page=100&page=${page+1}>; rel="next"`:""};};
  assert.deepEqual((await new GitHubClient(key,http).all("/orgs/acme/projectsV2?per_page=100")).map(row=>row.id),[1,2,3]);assert.equal(seen.length,3);
  for(const next of ["https://attacker.test/orgs/acme/projectsV2","https://api.github.com/user","https://api.github.com/orgs/acme/projectsV2?per_page=100"]){
    await assert.rejects(()=>new GitHubClient(key,async()=>({body:[],link:`<${next}>; rel="next"`})).all("/orgs/acme/projectsV2?per_page=100"),/pagination/);
  }
});
test("GitHub issue identities and destinations remain distinct across repositories and providers",()=>{
  const issue=mapGitHubIssue(restIssue(1),"acme")!,other=mapGitHubIssue(restIssue(1,"api"),"acme")!;
  assert.notEqual(sourceIdentity(issue),sourceIdentity(other));assert.notEqual(sourceIdentity(issue),sourceIdentity({...issue,source:"jira"}));
  assert.equal(issue.description.length,"Full description ".repeat(30).length);assert.equal(issue.assignee,"sam");assert.equal(issueTargetUrl(issue),"https://github.com/acme/web/issues/1");
  assert.equal(issueTargetUrl({...issue,github:{...issue.github!,kind:"pull"}}),"https://github.com/acme/web/pull/1");
  assert.equal(issueTargetUrl({...issue,github:{...issue.github!,repo:".."}}),null);
  assert.equal(mapGitHubIssue({...restIssue(1),html_url:"https://attacker.test/acme/web/issues/1"},"acme"),null);
  const data=sampleDashboard();assert.deepEqual(filterDashboard({...data,issues:[...data.issues,issue]},"github").issues,[issue]);
});
test("GitHub personal collections follow pagination without inventing workflow status",async()=>{
  const http:GitHubHttp=async path=>{const query=new URL(path,"https://api.github.com").searchParams;if(query.get("state")==="closed")return {body:[{...restIssue(9),state:"closed",closed_at:new Date().toISOString()}],link:""};return {body:[restIssue(query.get("filter")==="assigned"?1:2)],link:""};};
  const personal=await new GitHubClient(key,http).personal(true);assert.equal(personal.issues[0].status,"Open");assert.equal(personal.issues[0].statusCategory,"new");assert.equal(personal.shipped[0].statusCategory,"done");assert.equal(personal.library.length,3);
});
test("project reads paginate issues, pull requests, drafts and restricted items with real project fields",async()=>{
  const content=(type:string,number:number)=>({__typename:type,id:"issue-"+number,number,title:type+" "+number,body:"Project body",state:"OPEN",repository:{name:"web",owner:{login:"acme"}},createdAt:"2026-01-01T00:00:00Z",updatedAt:"2026-01-02T00:00:00Z",assignees:{nodes:[{login:"sam"}]},labels:{nodes:[]}});
  let calls=0;
  const http:GitHubHttp=async(path,method,body)=>{
    assert.equal(path,"/graphql");assert.equal(method,"POST");assert.equal((body as {query:string}).query,GITHUB_PROJECT_QUERY);assert.ok(GITHUB_PROJECT_QUERY.includes("archivedStates:[ARCHIVED,NOT_ARCHIVED]"));const cursor=(body as {variables:{cursor:string|null}}).variables.cursor;calls++;
    const raw=cursor?[{id:"p2",content:content("PullRequest",2),isArchived:true},{id:"draft",content:content("DraftIssue",0)},{id:"private",content:null}]:[{id:"p1",content:content("Issue",1),fieldValues:{nodes:[{name:"In progress",field:{name:"Status"}},{name:"High",field:{name:"Priority"}},{date:"2026-02-01",field:{name:"Due date"}}]}}];
    return {link:"",body:{data:{organization:{projectV2:{number:1,title:"Roadmap",fields:{nodes:[{name:"Status",options:[{name:"Todo"},{name:"In progress"},{name:"Done"}]}]},items:{totalCount:4,nodes:raw,pageInfo:{hasNextPage:!cursor,endCursor:cursor?null:"cursor-1"}}}}}}};
  };
  const view=await new GitHubClient(key,http).project(1);assert.equal(calls,2);assert.equal(view.items.length,3);assert.equal(view.restricted,1);assert.equal(view.archived,1);
  assert.equal(view.items[0].statusCategory,"indeterminate");assert.equal(view.items[0].priority,"High");assert.equal(view.items[0].due,"2026-02-01");assert.equal(view.items[1].github?.kind,"pull");assert.equal(issueTargetUrl(view.items[2]),"https://github.com/orgs/acme/projects/1");assert.ok(view.columns.some(column=>column.name==="Done"));
});
test("incomplete GraphQL reads are surfaced instead of becoming successful empty boards",async()=>{
  await assert.rejects(()=>new GitHubClient(key,async()=>({link:"",body:{errors:[{type:"RATE_LIMITED"}]}})).project(1),error=>typeof error==="object"&&error!==null&&"status" in error&&error.status===429);
  await assert.rejects(()=>new GitHubClient(key,async()=>({link:"",body:{errors:[{type:"FORBIDDEN",message:"denied"}]}})).project(1),/permissions/);
  await assert.rejects(()=>new GitHubClient(key,async()=>({link:"",body:{data:{organization:{projectV2:{title:"Roadmap",items:{nodes:[],pageInfo:{hasNextPage:true,endCursor:null}}}}}}})).project(1),/pagination/);
  await assert.rejects(()=>new GitHubClient(key,async()=>({link:"",body:{data:{organization:{projectV2:{title:"Roadmap",items:{totalCount:4,nodes:[],pageInfo:{hasNextPage:false}}}}}}})).project(1),/count/);
});
