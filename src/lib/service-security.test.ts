import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { expectedOrigin, allowedMutation, rateLimit, guardMutation, auditConnection } from './service-security.ts';
import { eraseSyncedAccount } from './account-data.ts';
import { SyncStore } from './sync-store.ts';
import { registerAccount, saveAdoKey, findSession, deleteAccount, accountPreferences } from './accounts.ts';
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'folio-service-'));process.env.FOLIO_DATA_DIR=dir;process.env.FOLIO_SECRET_KEY=Buffer.alloc(32,8).toString('base64');
const request=(headers:Record<string,string>={})=>new Request('https://folio.test/api/login',{method:'POST',headers});
test('mutations require same origin and the app header',()=>{
  assert.equal(expectedOrigin(request()),'https://folio.test');
  assert.equal(expectedOrigin(request({host:'example.test'})),'https://example.test');
  assert.equal(allowedMutation(request()),false);assert.equal(guardMutation(request(),'test')?.status,403);
  assert.ok(allowedMutation(request({Origin:'https://folio.test','X-Folio-Action':'1'})));
  assert.equal(allowedMutation(request({Origin:'https://other.test','X-Folio-Action':'1'})),false);
});
test('limits survive requests and normalize email; audit omits raw identifiers',()=>{
  for(let i=0;i<12;i++)assert.equal(rateLimit(request(),'login','A@EXAMPLE.COM',100),0);
  assert.equal(rateLimit(request(),'login','a@example.com',101),900);assert.equal(rateLimit(request(),'login','a@example.com',900101),0);
  assert.equal(guardMutation(request({Origin:'https://folio.test','X-Folio-Action':'1'}),'guard','x@example.com'),null);
  auditConnection('private-user-id','ado','connect');const db=new DatabaseSync(path.join(dir,'security.sqlite'));
  assert.ok(!JSON.stringify(db.prepare('SELECT * FROM audit').all()).includes('private-user-id'));db.close();
});
test('preferences are per account and deletion invalidates sessions and credentials',async()=>{
  const a=await registerAccount({name:'A',email:'a@example.com',password:'a unique passphrase'});const b=await registerAccount({name:'B',email:'b@example.com',password:'another passphrase'});
  await saveAdoKey(a.account.id,{token:'sample-token',orgs:['org'],user:'A'});
  assert.deepEqual(await accountPreferences(a.account.id,'dark'),{theme:'dark',profile:null,workspaceSources:null});assert.deepEqual(await accountPreferences(b.account.id),{theme:'system',profile:null,workspaceSources:null});
  const profile={role:'scrum-master' as const,wipLimit:4,context:{source:'jira' as const,kind:'board' as const,id:'42',name:'Team flow'}};
  assert.deepEqual((await accountPreferences(a.account.id,undefined,profile)).profile,profile);
  assert.deepEqual((await accountPreferences(a.account.id,'light')).profile,profile,'theme updates preserve the workspace role');
  assert.equal((await accountPreferences(b.account.id)).profile,null,'profiles are isolated between accounts');
  const configured=await accountPreferences(a.account.id,undefined,undefined,['jira']);assert.deepEqual(configured.workspaceSources,['jira']);assert.equal(configured.theme,'light');assert.deepEqual(configured.profile,profile);
  assert.deepEqual((await accountPreferences(a.account.id,'dark')).workspaceSources,['jira'],'theme updates preserve source configuration');
  assert.deepEqual((await accountPreferences(a.account.id,undefined,{...profile,wipLimit:7})).workspaceSources,['jira'],'profile updates preserve source configuration');
  assert.equal((await accountPreferences(b.account.id)).workspaceSources,null,'source configuration is per account');
  const configuredVisitor=await findSession(a.sessionId);assert.ok(configuredVisitor?.kind==='account');assert.deepEqual(configuredVisitor.account.workspaceSources,['jira']);assert.ok(configuredVisitor.ado,'turning off a source retains its saved connection');
  let wiped=false;await assert.rejects(()=>deleteAccount(a.account.id,'wrong',()=>{wiped=true;}));assert.equal(wiped,false);
  await deleteAccount(a.account.id,'a unique passphrase',()=>{wiped=true;});assert.ok(wiped);assert.equal(await findSession(a.sessionId),null);assert.ok(await findSession(b.sessionId));
  assert.ok(!fs.readFileSync(path.join(dir,'folio.json'),'utf8').includes('sample-token'));
});
test('sync erasure removes owned resources and refuses active worker leases',()=>{
  const file=path.join(dir,'delete.sqlite');let store=new SyncStore(file);store.configure('a','owner',false);store.configure('b','other',false);store.registerOwner('action-only','owner');store.db.prepare("INSERT INTO writes VALUES(?,?,?,?,?)").run('action-only','id','{}','done','{}');store.put('a','g','issue','X',{});store.put('b','g','issue','Y',{});
  store.db.prepare('UPDATE scopes SET lease_until=? WHERE scope=?').run(Date.now()+60000,'a');store.close();assert.throws(()=>eraseSyncedAccount('owner',new SyncStore(file)));
  store=new SyncStore(file);store.db.prepare('UPDATE scopes SET lease_until=0').run();store.close();eraseSyncedAccount('owner',new SyncStore(file));store=new SyncStore(file);assert.equal(store.state('a'),null);assert.ok(store.state('b'));assert.equal(store.count('a','g','issue'),0);assert.equal(store.db.prepare('SELECT count(*) AS n FROM writes WHERE scope=?').get('action-only')?.n,0);assert.throws(()=>store.registerOwner('late-write','owner'),/deleted/);store.close();
});
