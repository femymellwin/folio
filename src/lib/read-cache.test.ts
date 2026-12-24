import { test } from "node:test";
import assert from "node:assert/strict";
import { ReadCache } from "./read-cache.ts";
import { cachedJiraDashboard, clearJiraCache } from "./jira-cache.ts";
import { jiraTlsAgent } from "./jira-tls.ts";
import { sampleDashboard } from "./sample.ts";

test("source reads deduplicate, isolate scopes and never let consumers mutate cached data",async()=>{
  const cache = new ReadCache<{items:string[]}>(100,1000);
  let calls=0;const load=async()=>{calls++;return {items:["A"]};};
  const [a,b]=await Promise.all([cache.read("a",load,{now:1}),cache.read("a",load,{now:1})]);
  a.value.items.push("changed");assert.deepEqual(b.value.items,["A"]);
  assert.deepEqual((await cache.read("a",load,{now:50})).value.items,["A"]);assert.equal(calls,1);
  await cache.read("b",load,{now:50});assert.equal(calls,2);
  await cache.read("a",load,{now:102});assert.equal(calls,3);
  await cache.read("a",load,{now:103,fresh:true});assert.equal(calls,4);
});
test("temporary failures preserve a dated last success without extending its maximum age",async()=>{
  const cache=new ReadCache<number[]>(100,1000);let failures=0;
  await cache.read("a",async()=>[1,2],{now:1});
  const fail=async()=>{failures++;throw Object.assign(new Error("unavailable"),{status:503});};
  const stale=await cache.read("a",fail,{now:102});assert.equal(stale.stale,true);assert.equal(stale.fetchedAt,new Date(1).toISOString());assert.deepEqual(stale.value,[1,2]);
  await cache.read("a",fail,{now:103});assert.equal(failures,1,"failure cooldown prevents a request storm");
  await cache.read("a",fail,{now:104,fresh:true});assert.equal(failures,2,"manual retry bypasses the cooldown");
  await assert.rejects(()=>cache.read("a",fail,{now:1002}),/unavailable/);
});
test("authentication and permission failures discard a cached source instead of serving it",async()=>{
  for(const status of [401,403]){const cache=new ReadCache<number>(100);await cache.read("a",async()=>7,{now:1});await assert.rejects(()=>cache.read("a",async()=>{throw {status};},{now:102}),e=>(e as {status:number}).status===status);await assert.rejects(()=>cache.read("a",async()=>{throw new Error("offline");},{now:103}),/offline/);}
});
test("clearing a scope and eviction remove old cached views",async()=>{
  const cache=new ReadCache<number>(100,1000,2);await cache.read("a:one",async()=>1,{now:1});await cache.read("b:one",async()=>2,{now:2});cache.clear("a:");await assert.rejects(()=>cache.read("a:one",async()=>{throw new Error("cleared");},{now:3}),/cleared/);
  await cache.read("c:one",async()=>3,{now:4});await cache.read("d:one",async()=>4,{now:5});await assert.rejects(()=>cache.read("b:one",async()=>{throw new Error("evicted");},{now:6}),/evicted/);
});
test("Jira cache keys include account, site, email and credential, and source merges cannot contaminate it",async()=>{
  const auth={mode:"live" as const,site:"https://jira.example.com",email:"a@example.com",token:"test-token-one"};
  let calls=0;const load=async()=>{calls++;return sampleDashboard();};
  try{const result=await cachedJiraDashboard("cache-account",auth,load);result.value.issues.length=0;assert.ok((await cachedJiraDashboard("cache-account",auth,load)).value.issues.length>0);assert.equal(calls,1);
    for(const patch of [{token:"test-token-two"},{site:"https://other.example.com"},{email:"b@example.com"}])await cachedJiraDashboard("cache-account",{...auth,...patch},load);
    await cachedJiraDashboard("other-account",auth,load);assert.equal(calls,5);
    clearJiraCache("cache-account");await cachedJiraDashboard("cache-account",auth,load);assert.equal(calls,6);
  }finally{clearJiraCache("cache-account");clearJiraCache("other-account");}
});
test("Jira's transport always verifies TLS certificates",()=>{const agent=jiraTlsAgent();assert.equal(agent.options.rejectUnauthorized,true);agent.destroy();});
