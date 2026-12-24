import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {WorkItem} from './types';
import {dueBucket,isBlockedWork,matchesWorkLens,summarizeWork,groupWork,openWorkDistribution} from './work-presentation.ts';
import {sampleDashboard} from './sample.ts';
const now=new Date('2026-12-22T12:00:00Z');const base=sampleDashboard(now).issues[0];
const item=(key:string,patch:Partial<WorkItem>={}):WorkItem=>({...base,key,status:'To Do',statusCategory:'new',priority:'Low',labels:[],due:null,updated:'2026-12-22T08:00:00Z',source:'jira',...patch});
test('deadline buckets partition open work at UTC boundaries',()=>{
  const stamps=['2026-12-21','2026-12-22','2026-12-29','2026-12-30',null,'invalid'];
  assert.deepEqual(stamps.map(due=>dueBucket(item('X',{due}),now)),['overdue','today','soon','later','no-date','no-date']);
  assert.equal(dueBucket(item('X',{due:'2026-12-21',statusCategory:'done'}),now),'closed');
});
test('actionable lenses handle overlap, blockers without a high score, and stale active work',()=>{
  const blocked=item('B',{labels:['Blocked'],due:'2026-12-20'});assert.ok(isBlockedWork(blocked));assert.ok(matchesWorkLens(blocked,'attention',now));assert.ok(matchesWorkLens(blocked,'overdue',now));assert.ok(matchesWorkLens(blocked,'blocked',now));
  assert.ok(matchesWorkLens(item('S',{statusCategory:'indeterminate',updated:'2026-12-15T12:00:00Z'}),'stale',now));assert.ok(!matchesWorkLens(item('N',{updated:'2026-01-01'}),'stale',now));
  for(const lens of ['active','overdue','blocked','due','stale','no-date','later','today','soon','attention','all'] as const)assert.ok(!matchesWorkLens(item('D',{statusCategory:'done',labels:['blocked']}),lens,now));
  assert.ok(matchesWorkLens(item('T',{due:'2026-12-22'}),'due',now));assert.ok(!matchesWorkLens(item('T',{due:'2026-12-22'}),'soon',now));assert.ok(matchesWorkLens(item('W',{due:'2026-12-29'}),'soon',now));assert.ok(matchesWorkLens(item('L',{due:'2026-12-30'}),'later',now));assert.ok(matchesWorkLens(item('N'),'no-date',now));
});
test('summary deduplicates identities, excludes old/future/unknown resolutions and keeps dates disjoint',()=>{
  const jira=item('X',{due:'2026-12-21',labels:['blocked']});const ado=item('X',{source:'ado',ado:{org:'O',id:1,project:'P',url:'',area:'',iteration:''}});
  const done=(key:string,resolved:string|null)=>item(key,{statusCategory:'done',resolved});
  const result=summarizeWork([jira,jira,ado],[done('old','2026-12-08T23:59:59Z'),done('start','2026-12-09T00:00:00Z'),done('future','2026-12-23T00:00:00Z'),done('unknown',null)],now);
  assert.equal(result.open.length,2);assert.equal(result.counts.blocked,1);assert.equal(result.counts.overdue,1);assert.equal(result.done.length,1);assert.equal(result.unknownResolution,1);assert.equal(result.deadlines.reduce((sum,row)=>sum+row.count,0),2);
});
test('grouping separates matching project names across providers and organizations',()=>{
 const list=[item('J'),item('A',{source:'ado',ado:{org:'One',id:1,project:'P',url:'',area:'',iteration:''}}),item('B',{source:'ado',ado:{org:'Two',id:1,project:'P',url:'',area:'',iteration:''}})];
 assert.equal(groupWork(list,'project').length,3);assert.equal(groupWork(list,'source').length,3);assert.equal(groupWork(list,'none')[0].items.length,3);assert.equal(groupWork([item('N',{assignee:null})],'assignee')[0].title,'Unassigned');
});
test('the visual distribution counts each open source identity once and separates blockers',()=>{
 const todo=item('A');const list=[todo,todo,item('B',{statusCategory:'indeterminate'}),item('C',{statusCategory:'indeterminate',labels:['blocked']}),item('D',{status:'Blocked'}),item('E',{statusCategory:'undefined'}),item('F',{statusCategory:'done',labels:['blocked']}),item('A',{source:'ado',ado:{org:'O',id:1,project:'P',url:'',area:'',iteration:''}})];
 const rows=openWorkDistribution(list);assert.deepEqual(rows.map(row=>row.value),[2,1,2,1]);assert.equal(rows.reduce((sum,row)=>sum+row.value,0),6);assert.equal(openWorkDistribution([]).reduce((sum,row)=>sum+row.value,0),0);
});
