import {test} from 'node:test';
import assert from 'node:assert/strict';
import {burndown,readWorkUpdates,sprintAnalytics,standupPeople} from './sprint-analytics.ts';
import {sampleDashboard} from './sample.ts';
const iteration={id:'1',name:'Sprint 1',path:'P\\Sprint 1',start:'2026-01-01',finish:'2026-01-03',timeFrame:'past'};
test('burndown carries observed remaining work, respects membership and leaves future days unknown',()=>{
 const days=burndown(iteration,[{key:'1',updates:[{at:'2025-12-30T12:00:00Z',remaining:8,iteration:iteration.path},{at:'2026-01-02T10:00:00Z',remaining:3}]}],new Date('2026-01-02T22:00:00Z'));
 assert.deepEqual(days.map(day=>day.remaining),[8,3,null]);assert.deepEqual(burndown({...iteration,start:null},[]),[]);
 assert.equal(burndown(iteration,[{key:'1',updates:[{at:'2025-12-30',remaining:8,iteration:'Other'}]}])[0].remaining,null);
});
test('update reader pages histories and retains numeric zero',async()=>{
 let count=0;const updates=await readWorkUpdates(async url=>{count++;assert.ok(url.startsWith('https://dev.azure.com/'));return {value:count===1?Array.from({length:200},(_,id)=>({id,revisedDate:'2026-01-01',fields:{'System.IterationPath':{newValue:iteration.path},'Microsoft.VSTS.Scheduling.RemainingWork':{newValue:0}}})):[]};},'org','P',1);
 assert.equal(count,2);assert.equal(updates[0].remaining,0);await assert.rejects(()=>readWorkUpdates(async()=>({}),'org','P',1));await assert.rejects(()=>readWorkUpdates(async()=>({}),'../bad','P',1));
});
test('standup uses resolution date rather than last updated for yesterday',()=>{
 const item=sampleDashboard().issues[0];const rows=standupPeople([{...item,assignee:'Ana',statusCategory:'done',resolved:'2026-01-01T10:00:00Z',updated:'2026-01-02'},{...item,key:'B',assignee:null,statusCategory:'indeterminate',labels:['blocked']}],new Date('2026-01-02'));
 assert.equal(rows.find(row=>row.name==='Ana')?.done.length,1);assert.equal(rows.find(row=>row.name==='Unassigned')?.blocked.length,1);
});
test('velocity uses end-of-sprint ASOF queries and reports inaccessible snapshots',async()=>{
 let query='';const result=await sprintAnalytics(async (url,init)=>{
 if(url.includes('teamsettings/iterations?'))return {value:[{id:'1',name:'Sprint 1',path:iteration.path,attributes:{startDate:iteration.start,finishDate:iteration.finish,timeFrame:'past'}}]};
 if(url.includes('/wiql?')){query=JSON.stringify(init?.body);return {workItems:[]};}throw new Error('unexpected '+url);
 },'org','O','P','Team','1',[]);
 assert.ok(query.includes('ASOF'));assert.equal(result.velocity[0].completed,0);assert.equal(result.covered,0);
 const failed=await sprintAnalytics(async url=>{if(url.includes('iterations?'))return {value:[{id:'1',name:'Sprint 1',path:iteration.path,attributes:{finishDate:iteration.finish}}]};throw new Error('denied');},'org','O','P','Team','1',[]);
 assert.equal(failed.velocity[0].completed,null);
});
