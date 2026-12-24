import { test } from "node:test";
import assert from "node:assert/strict";
import { sourceHealth,sourceFailure } from "./source-health.ts";
import { sampleDashboard } from "./sample.ts";
import { JiraRequestError } from "./jira.ts";
import type { SourceStatus } from "./types";
const status=(health:SourceStatus["health"],patch:Partial<SourceStatus>={}):SourceStatus=>({source:"jira",name:"Jira",count:0,fetchedAt:null,health,...patch});
test("source health distinguishes empty, unavailable, stale and partially readable workspaces",()=>{
 const data=sampleDashboard();data.mode="live";data.sources={jira:true,ado:false,adoOrgs:[],status:[status("error",{errorKind:"certificate",message:"Certificate could not be verified"})]};
 assert.equal(sourceHealth(data,"jira").available,false);assert.equal(sourceHealth(data,"jira").label,"Unavailable");assert.equal(sourceHealth(data,"jira").lastRead,null);
 data.sources.status=[status("empty",{fetchedAt:data.fetchedAt})];assert.equal(sourceHealth(data,"jira").available,true);assert.equal(sourceHealth(data,"jira").state,"ready");
 data.sources.status=[status("stale",{fetchedAt:data.fetchedAt})];assert.equal(sourceHealth(data,"jira").label,"Saved view");
 data.sources.status.push(status("error"));assert.equal(sourceHealth(data,"jira").state,"partial");assert.equal(sourceHealth(data,"jira").available,true);
 data.sources.status=[status("error",{errorKind:"auth"})];assert.equal(sourceHealth(data,"jira").canRetry,false);
 data.sources.ado=true;assert.equal(sourceHealth(data,"ado").available,false);assert.match(sourceHealth(data,"ado").message,/No readable/);
});
test("public source errors identify the actual failure and redact unexpected exceptions",()=>{
 for(const [code,message,kind] of [[0,"Jira's certificate could not be verified","certificate"],[0,"Could not reach Jira","network"],[401,"Rejected token","auth"],[403,"Cannot read project","permission"],[429,"Try later","rate-limit"],[503,"Unavailable","server"]] as const)assert.equal(sourceFailure(new JiraRequestError(code,message),"Jira").errorKind,kind);
 assert.doesNotMatch(sourceFailure(new Error("SECRET token in an unexpected transport error"),"Jira").message!,/SECRET/);
});
