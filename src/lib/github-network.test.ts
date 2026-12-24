import {test} from "node:test";
import assert from "node:assert/strict";
import https from "node:https";
import {EventEmitter} from "node:events";
import {GitHubError,githubConnectionFailure,githubTransport,retryGitHubRead} from "./github.ts";

test("connection messages distinguish DNS, TLS and dropped connections without disclosing raw errors",()=>{
  const secret="synthetic-private-header";
  for(const [code,phrase]of [["ECONNRESET","interrupted"],["ENOTFOUND","DNS"],["EPERM","blocked"],["UNABLE_TO_GET_ISSUER_CERT_LOCALLY","certificate"],["CERT_HAS_EXPIRED","certificate"]]){
    const failure=githubConnectionFailure(Object.assign(new Error(secret),{code}));
    assert.equal(failure.code,code);assert.ok(failure.message.includes(phrase));assert.ok(!failure.message.includes(secret));
    if(code==="ECONNRESET")assert.ok(!failure.message.includes("certificate"));
  }
  assert.equal(githubConnectionFailure({cause:{code:"ECONNRESET"}}).code,"ECONNRESET");
  assert.equal(githubConnectionFailure(new Error(secret)).code,"NETWORK_ERROR");
  assert.ok(!githubConnectionFailure(new Error(secret)).message.includes(secret));
});
test("temporary read failures retry once and log no request credentials",async t=>{
  const warnings:string[]=[];t.mock.method(console,"warn",(...args:unknown[])=>warnings.push(args.join(" ")));
  const calls:number[]=[],delays:number[]=[];
  const result=await retryGitHubRead(async attempt=>{calls.push(attempt);if(!attempt)throw Object.assign(new Error("synthetic-private-header"),{code:"ECONNRESET"});return "complete read";},async ms=>{delays.push(ms);});
  assert.equal(result,"complete read");assert.deepEqual(calls,[0,1]);assert.deepEqual(delays,[350]);assert.equal(warnings.length,1);assert.ok(!warnings[0].includes("synthetic-private-header"));
  let count=0;await assert.rejects(()=>retryGitHubRead(async()=>{count++;throw {code:"EAI_AGAIN"};},async()=>{}),error=>error instanceof GitHubError&&error.code==="EAI_AGAIN");assert.equal(count,2);
});
test("read retries do not hide denied credentials, rate limits or certificate and permission failures",async()=>{
  for(const error of [new GitHubError(401,"Rejected"),new GitHubError(403,"Denied"),new GitHubError(429,"Limited"),{code:"CERT_HAS_EXPIRED"},{code:"EPERM"},{code:"ENOTFOUND"}]){
    let calls=0;await assert.rejects(()=>retryGitHubRead(async()=>{calls++;throw error;},async()=>{}));assert.equal(calls,1);
  }
});

class RequestStub extends EventEmitter {
  setTimeout(){return this;}
  write(){return true;}
  end(){}
  destroy(error?:Error){if(error)queueMicrotask(()=>this.emit("error",error));return this;}
}
for(const interrupted of ["request","response"] as const)test(`HTTPS ${interrupted} interruptions recover with a new verified agent`,async t=>{
  t.mock.method(console,"warn",()=>{});
  const agents:https.Agent[]=[];let calls=0;
  const fake=(...args:unknown[])=>{
    const options=args[1] as https.RequestOptions,callback=args[2] as (response:EventEmitter&{statusCode:number;headers:Record<string,string>})=>void;
    agents.push(options.agent as https.Agent);const attempt=calls++,request=new RequestStub();
    request.end=()=>queueMicrotask(()=>{
      if(!attempt&&interrupted==="request"){request.emit("error",Object.assign(new Error("synthetic-private-header"),{code:"ECONNRESET"}));return;}
      const response=Object.assign(new EventEmitter(),{statusCode:200,headers:{}});callback(response);
      if(!attempt){response.emit("aborted");response.emit("error",{code:"ECONNRESET"});return;}
      response.emit("data",Buffer.from('{"login":"sam"}'));response.emit("end");
    });return request;
  };
  t.mock.method(https,"request",fake as unknown as typeof https.request);
  const result=await githubTransport("synthetic-test-token")("/user");assert.equal((result.body as {login:string}).login,"sam");
  assert.equal(calls,2);assert.notEqual(agents[0],agents[1]);assert.equal(agents[1].options.rejectUnauthorized,true);
  const before=calls;assert.throws(()=>githubTransport("synthetic-test-token")("/user","POST"));assert.equal(calls,before);
});
