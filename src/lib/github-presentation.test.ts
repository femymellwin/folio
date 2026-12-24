import { test } from 'node:test';
import assert from 'node:assert/strict';
import { githubProjectId,orderedGitHubProjects,selectedGitHubProject } from './github-presentation.ts';
import type { GitHubProject } from './github.ts';
const project=(org:string,number:number,itemCount:number,closed=false):GitHubProject=>({org,number,itemCount,closed,title:org+' #'+number,description:'',updated:'',url:`https://github.com/orgs/${org}/projects/${number}`});
test('project selection opens populated work and remains scoped by organization',()=>{
  const empty=project('acme',9,0),work=project('acme',4,763),other=project('other',4,12),closed=project('acme',2,1000,true);
  const projects=[empty,closed,other,work];
  assert.equal(selectedGitHubProject(projects,''),work);assert.equal(selectedGitHubProject(projects,'other/4'),other);
  assert.equal(selectedGitHubProject(projects,'removed/4'),work);assert.notEqual(githubProjectId(work),githubProjectId(other));
  assert.deepEqual(orderedGitHubProjects(projects),[work,other,empty,closed]);assert.equal(projects[0],empty);
  assert.equal(selectedGitHubProject([],''),null);
});
