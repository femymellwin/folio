import {test} from "node:test";
import assert from "node:assert/strict";
import {sampleDashboard} from "./sample.ts";
import {personalOpenItems,focusItems,focusMatches,focusReasons} from "./personal-focus.ts";
import {GitHubClient,type GitHubHttp} from "./github.ts";
import {myItems,type AdoTransport} from "./ado.ts";
const now=new Date("2026-12-23T10:00:00Z"),base=sampleDashboard(now),fresh={...base.issues[0],key:"SELF-1",statusCategory:"new" as const,status:"Todo",priority:"Low",labels:[],due:null,updated:now.toISOString()};
test("the personal queue includes related open collections and excludes team libraries and closed work",()=>{
 const reported={...fresh,key:"SELF-2"},closed={...fresh,key:"SELF-3",statusCategory:"done" as const},unrelated={...fresh,key:"TEAM-9"};
 const data={...base,issues:[fresh],waiting:[fresh,reported,closed],watching:[reported],library:[unrelated]};
 assert.deepEqual(personalOpenItems(data).map(item=>item.key),["SELF-1","SELF-2"]);assert.ok(!focusItems(data,now).some(item=>item.key==="TEAM-9"));
});
test("attention is explainable and excludes quiet low-priority backlog",()=>{
 assert.deepEqual(focusReasons(fresh,now),[]);assert.equal(focusMatches(fresh,"attention",now),false);
 for(const item of [{...fresh,labels:["blocked"]},{...fresh,due:"2026-12-22"},{...fresh,due:"2026-12-26"},{...fresh,priority:"High"},{...fresh,statusCategory:"indeterminate" as const}])assert.equal(focusMatches(item,"attention",now),true);
 assert.deepEqual(focusReasons({...fresh,priority:"Critical",statusCategory:"done"},now),[]);
});
test("GitHub personal reads do not query closed issues unless explicitly requested",async()=>{
 const paths:string[]=[],key={org:"acme",user:"sam",token:"synthetic-token"};const http:GitHubHttp=async path=>{paths.push(path);return {body:[],link:""};};
 await new GitHubClient(key,http).personal();assert.equal(paths.length,3);assert.ok(paths.every(path=>path.includes("state=open")));assert.ok(!paths.some(path=>path.includes("filter=all")));
 paths.length=0;await new GitHubClient(key,http).personal(true);assert.equal(paths.length,4);assert.ok(paths.some(path=>path.includes("state=closed")));
});
test("GitHub organization pages default to open-only reads",async()=>{
 let requested="";await new GitHubClient({org:"acme",user:"sam",token:"synthetic-token"},async path=>{requested=path;return {body:[],link:""};}).issuePage();assert.ok(requested.includes("state=open"));
});
test("ADO personal WIQL excludes closed states unless completed history was requested",async()=>{
 const queries:string[]=[];const get:AdoTransport=async(_path,options)=>{if(options?.body&&typeof options.body==="object"&&"query"in options.body)queries.push(String(options.body.query));return {workItems:[]};};
 await myItems(get,"acme","AC");assert.ok(queries[0].includes("@Me"));assert.ok(queries[0].includes("NOT IN"));assert.ok(!queries[0].includes("@Today - 14"));
 await myItems(get,"acme","AC",true);assert.ok(queries[1].includes("@Today - 14"));
});
