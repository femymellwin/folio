import {test} from "node:test";
import assert from "node:assert/strict";
import {collectGitHubIssuePages,type GitHubIssuesRead} from "./github-issues-loader.ts";
import {mapGitHubIssue,type GitHubIssuePage} from "./github.ts";
const item=(number:number,org="acme")=>mapGitHubIssue({id:number,number,title:"Issue "+number,body:"Full issue description",html_url:`https://github.com/${org}/web/issues/${number}`,state:"open"},org)!;
const page=(org:string,number:number,nextPage:number|null):GitHubIssuePage=>({org,page:number,nextPage,totalPages:nextPage??number,items:[item(number,org)],unreadable:0,readAt:new Date().toISOString()});
function deferred<T>(){let resolve!:(value:T)=>void;const promise=new Promise<T>(done=>{resolve=done;});return {promise,resolve};}
test("the first issue page is published while later pages are still pending",async()=>{
  const second=deferred<GitHubIssuePage>(),firstShown=deferred<GitHubIssuesRead>(),snapshots:GitHubIssuesRead[]=[];
  const pending=collectGitHubIssuePages(["acme"],async(org,number)=>number===1?page(org,1,2):second.promise,read=>{snapshots.push(read);if(read.issues.length)firstShown.resolve(read);});
  const first=await firstShown.promise;assert.equal(first.issues.length,1);assert.equal(first.loading,true);assert.equal(first.complete,false);assert.equal(first.issues[0].description,"Full issue description");
  second.resolve(page("acme",2,null));const complete=await pending;assert.equal(complete.issues.length,2);assert.equal(complete.complete,true);assert.equal(complete.loading,false);assert.equal(complete.status[0].pages,2);assert.equal(first.issues.length,1);assert.ok(snapshots.length>=3);
});
test("a slow organization does not block the first rows from another organization",async()=>{
  const slow=deferred<GitHubIssuePage>(),fastShown=deferred<GitHubIssuesRead>();
  const pending=collectGitHubIssuePages(["slow","fast"],async org=>org==="slow"?slow.promise:page(org,1,null),read=>{if(read.status.find(entry=>entry.org==="fast")?.state==="ready")fastShown.resolve(read);});
  const fast=await fastShown.promise;assert.equal(fast.issues.length,1);assert.equal(fast.issues[0].github?.owner,"fast");assert.equal(fast.loading,true);
  slow.resolve(page("slow",1,null));assert.equal((await pending).issues.length,2);
});
test("a later network error preserves readable rows and marks the read incomplete",async()=>{
  const read=await collectGitHubIssuePages(["acme"],async(org,number)=>{if(number===2)throw Object.assign(new Error("Connection interrupted"),{status:502});return page(org,number,2);},()=>{});
  assert.equal(read.issues.length,1);assert.equal(read.complete,false);assert.equal(read.loading,false);assert.equal(read.status[0].state,"error");assert.match(read.status[0].message,/interrupted/);
});
test("denied credentials clear only the denied organization's rows",async()=>{
  const read=await collectGitHubIssuePages(["acme","other"],async(org,number)=>{if(org==="acme"&&number===2)throw Object.assign(new Error("Denied"),{status:403});return page(org,number,org==="acme"?2:null);},()=>{});
  assert.equal(read.issues.length,1);assert.equal(read.issues[0].github?.owner,"other");assert.equal(read.complete,false);assert.equal(read.status[0].count,0);
});
test("aborted reads do not request further pages or report completion",async()=>{
  const controller=new AbortController();let requests=0;
  const read=await collectGitHubIssuePages(["acme"],async org=>{requests++;return page(org,1,2);},read=>{if(read.issues.length)controller.abort();},{signal:controller.signal});
  assert.equal(requests,1);assert.equal(read.complete,false);
});
test("mismatched organizations and page loops cannot become successful reads",async()=>{
  for(const invalid of [{...page("other",1,null)},{...page("acme",1,2),nextPage:1}]){
    const read=await collectGitHubIssuePages(["acme"],async()=>invalid,()=>{});assert.equal(read.complete,false);assert.equal(read.status[0].state,"error");assert.equal(read.issues.length,0);
  }
});
test("a requested small batch stops without reading the remaining issue pages",async()=>{
 let requests=0;const read=await collectGitHubIssuePages(["acme"],async org=>{requests++;return page(org,1,2);},()=>{},{pageLimit:1});
 assert.equal(requests,1);assert.equal(read.loading,false);assert.equal(read.complete,false);assert.equal(read.status[0].state,"paused");assert.equal(read.issues.length,1);
});
