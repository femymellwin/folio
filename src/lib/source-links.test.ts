import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SOURCE_COOKIE,sourceFromPreference,sourcePreferenceCookie,sourceFromSearch,sourceFromValue,sourceLink } from './source-links.ts';
test('source scopes survive copied links, bare URLs and browser restarts', () => {
  for(const source of ['all','jira','ado','github'] as const){
    const url=new URL(sourceLink(source),'https://folio.example/'),cookie=sourcePreferenceCookie(source,true);
    assert.equal(url.origin,'https://folio.example');assert.equal(url.hash,'');
    assert.equal(sourceFromSearch(url.search),source);assert.equal(sourceFromPreference('',cookie),source);
    assert.ok(cookie.includes('Max-Age=31536000'));assert.ok(cookie.includes('SameSite=Lax; Secure'));
  }
});
test('an explicit dropdown or shared-link scope overrides the saved preference',()=>{
  assert.equal(sourceFromPreference('?source=jira',SOURCE_COOKIE+'=github'),'jira');
  assert.equal(sourceFromPreference('?source=all',SOURCE_COOKIE+'=jira'),'all');
  assert.equal(sourceFromPreference('?other=1','session=x; '+SOURCE_COOKIE+'=ado; other=foo'),'ado');
  assert.equal(sourceFromPreference('','session=x'),'all');
});
test('changing source preserves other query values without a scroll target',()=>{
  const url=new URL(sourceLink('ado','?signin=success&source=jira'),'https://folio.example/');
  assert.equal(url.searchParams.get('signin'),'success');assert.deepEqual(url.searchParams.getAll('source'),['ado']);assert.equal(url.hash,'');
});
test('unknown and repeated inputs cannot become arbitrary source scopes',()=>{
  for(const value of [undefined,null,'','Jira','azure','__proto__',{},[],['bad','ado']])assert.equal(sourceFromValue(value),'all');
  assert.equal(sourceFromValue(['ado','jira']),'ado');assert.equal(sourceFromSearch('?source=jira&source=ado'),'jira');
  assert.equal(sourceFromPreference('?source=bad','folio_source=jira'),'all');
  assert.equal(sourceFromPreference('','folio_source=javascript:alert(1)'),'all');
});
