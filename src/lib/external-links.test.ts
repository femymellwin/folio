import {test} from 'node:test';
import assert from 'node:assert/strict';
import {jiraTargetUrl,adoTargetUrl,issueTargetUrl,resourceTargetUrl} from './external-links.ts';
import {sampleDashboard} from './sample.ts';
test('Jira targets stay on the configured origin and validate target identifiers',()=>{
 const site='https://jira.example.com';assert.equal(jiraTargetUrl(site,'issue','WEB-12'),site+'/browse/WEB-12');assert.equal(jiraTargetUrl(site,'project','WEB'),site+'/browse/WEB');
 assert.equal(new URL(jiraTargetUrl(site,'board','18')!).searchParams.get('rapidView'),'18');assert.equal(new URL(jiraTargetUrl(site,'backlog','18')!).searchParams.get('view'),'planning.nodetail');assert.equal(new URL(jiraTargetUrl(site,'sprint','24')!).searchParams.get('jql'),'sprint = 24');
 assert.equal(jiraTargetUrl(site,'home'),site);assert.ok(jiraTargetUrl(site,'releases','WEB')?.includes('/projects/WEB?'));assert.equal(new URL(jiraTargetUrl(site,'query','project = "WEB"')!).searchParams.get('jql'),'project = "WEB"');
 for(const bad of ['javascript:alert(1)','http://jira.example.com','https://user:secret@jira.example.com'])assert.equal(jiraTargetUrl(bad,'issue','WEB-12'),null);
 assert.equal(jiraTargetUrl(site,'issue','../admin'),null);assert.equal(jiraTargetUrl(site,'board','https://elsewhere.test'),null);assert.equal(jiraTargetUrl(site,'query',''),null);
});
test('ADO links encode organization/project context and reject unsafe or missing references',()=>{
 assert.equal(adoTargetUrl('Example-Org','App Team',42),'https://dev.azure.com/Example-Org/App%20Team/_workitems/edit/42');assert.equal(adoTargetUrl('Example-Org'),'https://dev.azure.com/Example-Org');
 assert.equal(adoTargetUrl('../evil','P',1),null);assert.equal(adoTargetUrl('org','',1),null);assert.equal(adoTargetUrl('org','P',NaN),null);
 const item=sampleDashboard().issues[0];assert.equal(issueTargetUrl(item,'https://jira.example.com'),'https://jira.example.com/browse/'+item.key);assert.equal(issueTargetUrl(item),null);
 assert.equal(issueTargetUrl({...item,source:'ado',ado:{org:'org',project:'P',id:2,url:'javascript:alert(1)',area:'',iteration:''}}),'https://dev.azure.com/org/P/_workitems/edit/2');
 assert.equal(issueTargetUrl({...item,source:'ado',ado:undefined}),null);
});
test('resource links target actual projects, boards, sprints, epic issues and release searches',()=>{
 const site='https://jira.example.com';for(const action of ['project','board','sprint','children'] as const){const target=action==='project'?'WEB':action==='children'?'WEB-1':'12';assert.ok(resourceTargetUrl(site,'projects',{id:'x',title:'x',cells:{},action,target})?.startsWith(site));}
 assert.equal(new URL(resourceTargetUrl(site,'releases',{id:'9',title:'R',cells:{}})!).searchParams.get('jql'),'fixVersion = 9');assert.equal(resourceTargetUrl(site,'reports',{id:'Ana',title:'Ana',cells:{}}),null);
});
