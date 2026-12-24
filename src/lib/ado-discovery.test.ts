import { test } from 'node:test';
import assert from 'node:assert/strict';
import { discoverOrganizations, mapConcurrent } from './ado-discovery.ts';
import { cachedMyItems, clearAdoCache } from './ado-cache.ts';
import { AdoError } from './ado.ts';
test('discovery distinguishes readable, empty, denied and unavailable organizations', async () => {
  const checks = await discoverOrganizations(async url => { if (url.includes('/denied/')) throw new AdoError(403, 'denied'); if (url.includes('/offline/')) throw new Error('offline'); return { value: url.includes('/empty/') ? [] : [{ id: '1', name: 'Project' }] }; }, ['good','empty','denied','offline','good']);
  assert.deepEqual(checks.map(c => c.state), ['reachable','empty','denied','unavailable']); assert.equal(checks[0].firstProject,'Project');
  await assert.rejects(() => discoverOrganizations(async () => ({}), ['../bad']));
});
test('bounded fanout preserves order and isolates failures', async () => {
  let active=0, peak=0;
  const result=await mapConcurrent([1,2,3,4,5,6], 4, async n => { active++; peak=Math.max(peak,active); await new Promise(r=>setTimeout(r,2)); active--; if(n===3) throw new Error('no'); return n; });
  assert.equal(peak,4); assert.equal(result[2].status,'rejected'); assert.deepEqual(result[5],{status:'fulfilled',value:6});
  await assert.rejects(()=>mapConcurrent([],0,async()=>null));
});
test('ADO cache deduplicates, expires, isolates accounts and invalidates on disconnect', async () => {
  let calls=0;const load=async()=>{calls++;return [];};
  await Promise.all([cachedMyItems('a','org','O',load,1),cachedMyItems('a','org','O',load,1)]); assert.equal(calls,1);
  await cachedMyItems('b','org','O',load,2);assert.equal(calls,2);
  await cachedMyItems('a','org','O',load,120002);assert.equal(calls,3);
  clearAdoCache('a');await cachedMyItems('a','org','O',load,120003);assert.equal(calls,4);
  await assert.rejects(()=>cachedMyItems('fail','org','O',async()=>{throw new Error('failed');}));
  await cachedMyItems('fail','org','O',load); assert.equal(calls,5);
  clearAdoCache('a');clearAdoCache('b');clearAdoCache('fail');
});
test('project discovery follows continuation pages and refuses repeated cursors',async()=>{
  const {listProjects}=await import('./ado.ts');let calls=0;
  const projects=await listProjects(async url=>{calls++;return url.includes('continuationToken=next')?{value:[{id:'2',name:'B'}]}:{value:[{id:'1',name:'A'}],_folioContinuationToken:'next'};},'org');
  assert.equal(calls,2);assert.deepEqual(projects.map(project=>project.name),['A','B']);
  await assert.rejects(()=>listProjects(async()=>({value:[],_folioContinuationToken:'same'}),'org'),/repeated/);
});
