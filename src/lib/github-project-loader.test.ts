import {test} from "node:test";
import assert from "node:assert/strict";
import {collectGitHubProjectPages,type GitHubProjectState} from "./github-project-loader.ts";
import {mapGitHubProjectItem,type GitHubProjectPage} from "./github.ts";
const item=(id:string)=>mapGitHubProjectItem({id,content:{__typename:"DraftIssue",id,title:"Draft "+id,body:"Full project description"}},"acme",4)!;
const page=(id:string,nextCursor:string|null):GitHubProjectPage=>({project:{org:"acme",number:4,title:"Delivery",description:"",url:"https://github.com/orgs/acme/projects/4",closed:false,updated:""},items:[item(id)],columns:[{name:"Open",statusIds:["Open"]}],restricted:0,archived:0,warnings:[],readAt:new Date().toISOString(),nextCursor,totalCount:2});
function deferred<T>(){let resolve!:(value:T)=>void;const promise=new Promise<T>(done=>{resolve=done;});return {promise,resolve};}
test("project rows are visible before the final project page finishes",async()=>{
  const later=deferred<GitHubProjectPage>(),firstShown=deferred<GitHubProjectState>();
  const pending=collectGitHubProjectPages("acme",4,async cursor=>cursor?later.promise:page("a","next"),read=>{if(read.data?.items.length)firstShown.resolve(read);});
  const first=await firstShown.promise;assert.equal(first.data?.items.length,1);assert.equal(first.loading,true);assert.equal(first.data?.complete,false);
  later.resolve(page("b",null));const complete=await pending;assert.equal(complete.data?.items.length,2);assert.equal(complete.data?.complete,true);assert.equal(complete.data?.collected,2);assert.equal(first.data?.items.length,1);
});
test("a project count mismatch keeps visible rows but does not claim completeness",async()=>{
  const read=await collectGitHubProjectPages("acme",4,async()=>page("a",null),()=>{});assert.equal(read.data?.items.length,1);assert.equal(read.data?.complete,false);assert.match(read.error,/count/);
});
test("repeated project cursors and item IDs cannot silently produce a complete board",async()=>{
  for(const duplicate of [true,false]){
    let count=0;const read=await collectGitHubProjectPages("acme",4,async()=>{count++;return page(duplicate?"a":String(count),"repeated");},()=>{});
    assert.equal(read.data?.complete,false);assert.ok(read.error);assert.equal(count,2);
  }
});
test("a project permission denial clears partial rows",async()=>{
  const read=await collectGitHubProjectPages("acme",4,async cursor=>{if(cursor)throw Object.assign(new Error("Permission denied"),{status:403});return page("a","next");},()=>{});assert.equal(read.data,null);assert.match(read.error,/denied/);
});
test("project inspection stops after the requested batch until more is requested",async()=>{
 let requests=0;const read=await collectGitHubProjectPages("acme",4,async()=>{requests++;return page("a","next");},()=>{},undefined,1);
 assert.equal(requests,1);assert.equal(read.loading,false);assert.equal(read.data?.complete,false);assert.equal(read.data?.items.length,1);assert.equal(read.error,"");
});
