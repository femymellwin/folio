import { createHash } from "node:crypto";
import { ReadCache } from "./read-cache.ts";
import { GitHubClient, type GitHubKey, type GitHubCatalog, type GitHubProjectView,type GitHubIssueState } from "./github.ts";
const personalCache=new ReadCache<Awaited<ReturnType<GitHubClient["personal"]>>>(120_000);
const issuesCache=new ReadCache<Awaited<ReturnType<GitHubClient["organizationIssues"]>>>(120_000);
const issuePagesCache=new ReadCache<Awaited<ReturnType<GitHubClient["issuePage"]>>>(120_000);
const projectsCache=new ReadCache<GitHubCatalog>(120_000);
const boardCache=new ReadCache<GitHubProjectView>(120_000);
const projectPagesCache=new ReadCache<Awaited<ReturnType<GitHubClient["projectPage"]>>>(120_000);
const prefix=(account:string)=>createHash("sha256").update(account).digest("hex")+":";
const key=(account:string,credentials:GitHubKey)=>prefix(account)+credentials.org+":"+createHash("sha256").update(credentials.token).digest("hex");
export function clearGitHubCache(account:string){for(const cache of [personalCache,projectsCache,boardCache,issuesCache,issuePagesCache,projectPagesCache])cache.clear(prefix(account));}
export function githubPersonal(account:string,credentials:GitHubKey,fresh=false,includeClosed=false){return personalCache.read(key(account,credentials)+":"+includeClosed,()=>new GitHubClient(credentials).personal(includeClosed),{fresh});}
export function githubProjects(account:string,credentials:GitHubKey,fresh=false){return projectsCache.read(key(account,credentials),()=>new GitHubClient(credentials).projectCatalog(),{fresh});}
export function githubBoard(account:string,credentials:GitHubKey,number:number,fresh=false){return boardCache.read(key(account,credentials)+":"+number,()=>new GitHubClient(credentials).project(number),{fresh});}

export function githubIssues(account:string,credentials:GitHubKey,fresh=false,state:GitHubIssueState="open"){return issuesCache.read(key(account,credentials)+":"+state,()=>new GitHubClient(credentials).organizationIssues(state),{fresh});}
export function githubIssuePage(account:string,credentials:GitHubKey,page:number,fresh=false,state:GitHubIssueState="open"){return issuePagesCache.read(key(account,credentials)+":"+state+":"+page,()=>new GitHubClient(credentials).issuePage(page,state),{fresh});}
export function githubProjectPage(account:string,credentials:GitHubKey,number:number,cursor:string|null,fresh=false){return projectPagesCache.read(key(account,credentials)+":"+number+":"+createHash("sha256").update(cursor??"first").digest("hex"),()=>new GitHubClient(credentials).projectPage(number,cursor),{fresh});}
