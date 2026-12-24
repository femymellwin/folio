import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NAVIGATION, viewForSource, visibleNavigation } from './navigation.ts';

test('navigation respects the selected source and never requests an implicit switch', () => {
  for (const item of NAVIGATION) {
    for (const source of ['all', 'jira', 'ado', 'github'] as const) {
      const incompatible=item.needs&&item.needs!=='account'&&source!=='all'&&item.needs!==source;
      assert.equal(viewForSource(item.id,source),incompatible?'overview':item.id);
    }
  }
});
test('provider menus and command pages stay within the pinned source', () => {
  const connected={jira:true,ado:true,github:true,account:true};
  assert.deepEqual(visibleNavigation(connected).map(item=>item.id),NAVIGATION.map(item=>item.id));
  for(const source of ['jira','ado','github'] as const){
    const pages=visibleNavigation(connected,source);
    assert.ok(pages.some(item=>item.needs===source));
    assert.ok(pages.every(item=>!item.needs||item.needs==='account'||item.needs===source));
    assert.ok(pages.some(item=>item.id==='connections'));
  }
});
test('a disconnected provider is hidden without selecting another provider', () => {
  const pages=visibleNavigation({jira:false,ado:true,github:true,account:true},'jira');
  assert.ok(pages.every(item=>!item.needs||item.needs==='account'));
  assert.equal(viewForSource('overview','jira'),'overview');
  assert.ok(visibleNavigation({jira:true,ado:false,account:true}).every(item=>item.needs!=='ado'));
});
