import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { clearGitHubKey,connectionStatus,findSession,registerAccount,saveGitHubKey,saveGitHubConnections } from "./accounts.ts";
import { githubConnections } from "./github.ts";
test("GitHub credentials are account-bound, encrypted and omitted from connection responses",async()=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),"folio-github-storage-"));process.env.FOLIO_DATA_DIR=directory;process.env.FOLIO_SECRET_KEY=Buffer.alloc(32,17).toString("base64");
  try{
    const first=await registerAccount({name:"One",email:"one@example.test",password:"a long example passphrase"}),second=await registerAccount({name:"Two",email:"two@example.test",password:"another example passphrase"});
    await saveGitHubKey(first.account.id,{org:"acme",user:"one",token:"synthetic-github-token"});
    assert.ok(!fs.readFileSync(path.join(directory,"folio.json"),"utf8").includes("synthetic-github-token"));
    const visitor=await findSession(first.sessionId),other=await findSession(second.sessionId);assert.equal(visitor?.kind==="account"&&visitor.github?.token,"synthetic-github-token");assert.equal(other?.kind==="account"&&other.github,null);
    const status=await connectionStatus(first.account.id);assert.equal(status.github?.org,"acme");assert.ok(!JSON.stringify(status).includes("synthetic-github-token"));
    await saveGitHubConnections(first.account.id,[{org:"other",user:"two",token:"other-synthetic-token"}]);
    let updated=await findSession(first.sessionId);assert.ok(updated?.kind==="account"&&updated.github);assert.deepEqual(githubConnections(updated.github).map(key=>key.org),["acme","other"]);
    assert.equal(updated.github.token,"synthetic-github-token");
    await saveGitHubConnections(first.account.id,[{org:"acme",user:"one",token:"replacement-synthetic-token"}]);
    updated=await findSession(first.sessionId);assert.ok(updated?.kind==="account"&&updated.github);assert.equal(updated.github.extra?.[0].token,"other-synthetic-token");assert.equal(updated.github.token,"replacement-synthetic-token");
    const multiple=await connectionStatus(first.account.id);assert.equal(multiple.github?.connections?.length,2);assert.ok(!JSON.stringify(multiple).includes("synthetic-token"));
    await clearGitHubKey(first.account.id,"acme");updated=await findSession(first.sessionId);assert.ok(updated?.kind==="account"&&updated.github);assert.equal(updated.github.org,"other");assert.equal(updated.github.token,"other-synthetic-token");
    const disk=fs.readFileSync(path.join(directory,"folio.json"),"utf8");assert.ok(!disk.includes("synthetic-token"));
    await clearGitHubKey(first.account.id);const cleared=await findSession(first.sessionId);assert.equal(cleared?.kind==="account"&&cleared.github,null);
  }finally{fs.rmSync(directory,{recursive:true,force:true});}
});
