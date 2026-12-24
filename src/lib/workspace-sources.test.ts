import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type {SourceId,WorkItem} from "./types";
import {sampleDashboard} from "./sample.ts";
import {configuredSource,copyJiraSnapshot,parseWorkspaceSources,workspaceDashboard,workspaceProviders,workspaceSourceEnabled,workspaceSourceIds} from "./workspace-sources.ts";
import {accountPreferences,findSession,registerAccount,saveJiraKey} from "./accounts.ts";
import {SyncStore,syncScope} from "./sync-store.ts";
import {runWorkerStep} from "./sync-worker.ts";

const now=new Date("2026-12-24T12:00:00Z"),sample=sampleDashboard(now);
test("workspace configuration validates a nonempty provider combination and preserves legacy connected setups",()=>{
  assert.equal(parseWorkspaceSources(null),null);
  for(const invalid of [[],["all"],["jira","jira"],["azure"],{},"jira",undefined])assert.throws(()=>parseWorkspaceSources(invalid));
  assert.deepEqual(parseWorkspaceSources(["github","jira"]),["jira","github"]);
  assert.deepEqual(workspaceSourceIds(null,["ado"]),["ado"]);
  assert.deepEqual(workspaceSourceIds(undefined,[]),["jira","ado","github"]);
  assert.deepEqual(workspaceSourceIds(["github"],["jira","ado"]),["github"]);
});
test("all seven setups select only configured provider readers and keep a compatible global selection pinned",()=>{
  const providers={jira:{name:"Jira"},ado:{name:"ADO"},github:{name:"GitHub"}},ids:SourceId[]=["jira","ado","github"];
  for(let mask=1;mask<8;mask++){
    const chosen=ids.filter((_,index)=>mask&(1<<index)),readers=workspaceProviders(chosen,providers);
    assert.deepEqual(readers.connected,ids);assert.deepEqual(readers.configured,chosen);
    for(const id of ids){assert.equal(readers[id],chosen.includes(id)?providers[id]:null);assert.equal(workspaceSourceEnabled(chosen,id),chosen.includes(id));}
    for(const current of ["all",...ids] as const)assert.equal(configuredSource(current,chosen),chosen.length===1?chosen[0]:current==="all"||chosen.includes(current)?current:"all");
  }
});
test("disabled providers disappear from collections, errors, organization selectors and read status without mutating the original",()=>{
  const items:WorkItem[]=(["jira","ado","github"] as const).map((source,index)=>({...sample.issues[0],key:"FIX-"+index,id:"FIX-"+index,source}));
  const data={...sample,issues:items,waiting:items,watching:items,shipped:items,library:items,sources:{jira:true,ado:true,github:true,adoOrgs:["ado-org"],githubOrgs:["github-org"],githubOrg:"github-org",jiraError:"Jira fixture error",adoError:"ADO fixture error",githubError:"GitHub fixture error",status:items.map(item=>({source:item.source!,name:item.source!,health:"healthy" as const,count:1,fetchedAt:now.toISOString()}))}};
  for(const selected of ["jira","ado","github"] as const){
    const next=workspaceDashboard(data,[selected]);
    for(const list of [next.issues,next.waiting,next.watching,next.shipped,next.library])assert.deepEqual(list.map(item=>item.source),[selected]);
    assert.deepEqual(next.sources?.status?.map(entry=>entry.source),[selected]);assert.deepEqual(next.sources?.connected,["jira","ado","github"]);
    assert.deepEqual(next.sources?.adoOrgs,selected==="ado"?["ado-org"]:[]);assert.deepEqual(next.sources?.githubOrgs,selected==="github"?["github-org"]:undefined);
    assert.equal(next.sources?.jiraError,selected==="jira"?"Jira fixture error":undefined);
  }
  assert.equal(data.library.length,3);assert.equal(data.sources.status.length,3);
});
test("combining a dashboard cannot mutate or contaminate the cached Jira arrays",()=>{
  const cached={...sample,issues:[...sample.issues],waiting:[...sample.waiting],watching:[...sample.watching],shipped:[...sample.shipped],library:[...sample.library]},before=JSON.stringify(cached);
  const first=copyJiraSnapshot(cached);for(const list of [first.issues,first.waiting,first.watching,first.shipped,first.library])list.push({...sample.issues[0],source:"github"});
  assert.equal(JSON.stringify(cached),before);
  const second=copyJiraSnapshot(first);for(const list of [second.issues,second.waiting,second.watching,second.shipped,second.library])assert.ok(list.every(item=>(item.source??"jira")==="jira"));
});
test("turning Jira off pauses its saved worker checkpoint without reading the provider or discarding credentials",async()=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),"folio-source-settings-")),previous=process.env.FOLIO_DATA_DIR;
  process.env.FOLIO_DATA_DIR=directory;const store=new SyncStore(":memory:");
  try{
    const signed=await registerAccount({name:"Fixture",email:"source-settings@example.test",password:"fixture workspace passphrase"}),jira={site:"https://jira.example.test",email:"fixture@example.test",token:"synthetic-local-fixture-token"};
    await saveJiraKey(signed.account.id,jira);await accountPreferences(signed.account.id,undefined,undefined,["github"]);
    const scope=syncScope(signed.account.id,{mode:"live",...jira}),state=store.configure(scope,signed.account.id,true);assert.equal(state.phase,"idle");
    assert.equal(await runWorkerStep(store),true);const paused=store.state(scope)!;
    assert.equal(paused.enabled,true);assert.equal(paused.phase,"idle");assert.equal(paused.error,"");assert.ok(paused.nextRun>Date.now());assert.equal(paused.attempts,0);
    const visitor=await findSession(signed.sessionId);assert.ok(visitor?.kind==="account"&&visitor.jira);assert.deepEqual(visitor.account.workspaceSources,["github"]);
  }finally{store.close();if(previous===undefined)delete process.env.FOLIO_DATA_DIR;else process.env.FOLIO_DATA_DIR=previous;fs.rmSync(directory,{recursive:true,force:true});}
});
