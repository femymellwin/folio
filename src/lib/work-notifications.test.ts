import {test} from "node:test";
import assert from "node:assert/strict";
import {sampleDashboard} from "./sample.ts";
import {decodeWorkNotices,emptyWorkNotices,observeWork,safeNoticeHref} from "./work-notifications.ts";
const now=new Date("2026-12-23T10:00:00Z"),base=sampleDashboard(now).issues[0],item={...base,key:"SELF-1",description:"Never store this description",statusCategory:"new" as const,priority:"Low",labels:[],due:null,updated:now.toISOString()};
test("the first read produces one summary and repeated refreshes do not duplicate notifications",()=>{
 const first=observeWork(emptyWorkNotices(),[item],[],"","https://jira.example.com",now);assert.equal(first.notices.length,1);assert.equal(first.notices[0].kind,"ready");assert.equal(observeWork(first,[item],[],"","https://jira.example.com",now),first);assert.ok(!JSON.stringify(first).includes(item.description));
});
test("new personal work and new attention get grouped, and closed work stays silent",()=>{
 const first=observeWork(emptyWorkNotices(),[item],[],"","https://jira.example.com",now),next=observeWork(first,[item,{...item,key:"SELF-2"},{...item,key:"SELF-3"},{...item,key:"SELF-4",statusCategory:"done"}],[],"","https://jira.example.com",new Date(now.getTime()+1000));
 assert.equal(next.notices[0].kind,"new");assert.equal(next.notices[0].count,2);
 const attention=observeWork(next,[{...item,labels:["blocked"]}],[],"","https://jira.example.com",new Date(now.getTime()+2000));assert.equal(attention.notices[0].kind,"attention");
});
test("page-by-page team discovery updates one popup for the requested batch",()=>{
 const initial=observeWork(emptyWorkNotices(),[],[],"","",now),one=observeWork(initial,[],[{...item,key:"TEAM-1"}],"batch","",now),two=observeWork(one,[],[{...item,key:"TEAM-1"},{...item,key:"TEAM-2"}],"batch","",new Date(now.getTime()+1000));
 assert.equal(two.notices.length,1);assert.equal(two.notices[0].count,2);assert.equal(two.toastId,one.toastId);
});
test("muted popups retain notification history and stored payloads remain bounded",()=>{
 const muted=observeWork({...emptyWorkNotices(),popups:false},[item],[],"","",now);assert.equal(muted.toastId,null);assert.equal(muted.notices.length,1);
 const restored=decodeWorkNotices(JSON.stringify({...muted,toastId:"old"}));assert.equal(restored.toastId,null);assert.equal(restored.popups,false);assert.deepEqual(decodeWorkNotices("broken"),emptyWorkNotices());
});
test("notification links reject script URLs and foreign Jira destinations",()=>{
 assert.equal(safeNoticeHref("javascript:alert(1)","github",""),null);assert.equal(safeNoticeHref("https://attacker.test/browse/SELF-1","jira","https://jira.example.com"),null);
 assert.equal(safeNoticeHref("https://github.com/acme/web/issues/1","github",""),"https://github.com/acme/web/issues/1");assert.ok(safeNoticeHref("https://jira.example.com/browse/SELF-1","jira","https://jira.example.com"));
});
