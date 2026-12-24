import {test} from 'node:test';
import assert from 'node:assert/strict';
import {jiraRequest} from './jira.ts';
import {adoTransport} from './ado.ts';
import {GET,POST,PUT,PATCH,DELETE} from '../app/api/actions/route.ts';

test('retired Jira action endpoint rejects every operation without reading credentials or a request body',async()=>{
  for(const handler of [GET,POST,PUT,PATCH,DELETE]){const response=handler();assert.equal(response.status,403);assert.equal((await response.json()).code,'READ_ONLY');}
});
test('Jira transport refuses mutations before making a network connection',async()=>{
  for(const method of ['POST','PUT','PATCH','DELETE'] as const)await assert.rejects(()=>jiraRequest('https://unreachable.invalid',{}, {method} as Parameters<typeof jiraRequest>[2]),error=>typeof error==='object'&&error!==null&&'status' in error&&error.status===405);
  await assert.rejects(()=>jiraRequest('https://unreachable.invalid',{}, {body:'{}'}),/read-only/);
});
test('ADO transport accepts read-query POST endpoints and blocks all other write operations',async()=>{
  const original=globalThis.fetch;const calls:string[]=[];
  globalThis.fetch=async(input)=>{calls.push(String(input));return Response.json({value:[]});};
  try{const get=adoTransport('fake-read-only-test-token');
    await get('https://dev.azure.com/org/Project/_apis/wit/wiql?api-version=7.1',{method:'POST',body:{query:'SELECT [System.Id] FROM WorkItems'}});
    await get('https://dev.azure.com/org/_apis/wit/workitemsbatch?api-version=7.1',{method:'POST',body:{ids:[1]}});
    for(const method of ['POST','PUT','PATCH','DELETE'])await assert.rejects(()=>get('https://dev.azure.com/org/Project/_apis/wit/workitems/$Task',{method} as Parameters<typeof get>[1]),/read-only/);
    await assert.rejects(()=>get('http://dev.azure.com/org/_apis/projects'),/Blocked/);assert.equal(calls.length,2);
  }finally{globalThis.fetch=original;}
});
