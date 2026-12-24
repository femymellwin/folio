import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchesSource, sourceIdentity, filterDashboard } from './sources.ts';
import { sampleDashboard } from './sample.ts';
test('source filtering treats legacy items as Jira and separates colliding keys', () => {
  const data = sampleDashboard();const item=data.issues[0];const ado={...item,source:'ado' as const,ado:{org:'org',project:'p',id:1,url:'',area:'',iteration:''}};
  assert.ok(matchesSource(item,'jira'));assert.ok(matchesSource(ado,'all'));assert.ok(!matchesSource(item,'ado'));assert.notEqual(sourceIdentity(item),sourceIdentity(ado));
  const filtered=filterDashboard({...data,issues:[item,ado]},'ado');assert.equal(filtered.issues.length,1);assert.equal(filtered.issues[0].source,'ado');
});
