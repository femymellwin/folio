import type { WorkItem } from './types';
import type { ExplorerAction, ExplorerRow } from './workspace-model';
const issueKey = /^[A-Z][A-Z0-9_]{0,30}-\d{1,12}$/;
const projectKey = /^[A-Z][A-Z0-9_]{0,30}$/;
const numeric = /^\d{1,12}$/;
export type JiraTarget = 'home' | 'issue' | 'project' | 'board' | 'backlog' | 'sprint' | 'query' | 'releases';
/** Construct links only on the configured Jira origin, never on an upstream-supplied URL. */
export function jiraTargetUrl(site: string, kind: JiraTarget, target = ''): string | null {
  let base: URL;
  try { base = new URL(site); } catch { return null; }
  if(base.protocol !== 'https:' || base.username || base.password) return null;
  const origin=base.origin;
  if(kind==='home')return origin;
  if(kind==='query')return target.trim() ? origin+'/issues/?'+new URLSearchParams({jql:target}).toString() : null;
  if(kind==='issue')return issueKey.test(target)?origin+'/browse/'+encodeURIComponent(target):null;
  if(kind==='project')return projectKey.test(target)?origin+'/browse/'+encodeURIComponent(target):null;
  if(kind==='releases')return projectKey.test(target)?origin+'/projects/'+encodeURIComponent(target)+'?'+new URLSearchParams({selectedItem:'com.atlassian.jira.jira-projects-plugin:release-page'}):null;
  if(!numeric.test(target))return null;
  if(kind==='sprint')return origin+'/issues/?'+new URLSearchParams({jql:'sprint = '+target});
  return origin+'/secure/RapidBoard.jspa?'+new URLSearchParams({rapidView:target,...(kind==='backlog'?{view:'planning.nodetail'}:{})});
}
export function adoTargetUrl(org: string, project = '', id?: number): string | null {
  if(!/^[A-Za-z0-9][A-Za-z0-9._-]{0,49}$/.test(org))return null;
  const base='https://dev.azure.com/'+encodeURIComponent(org);
  if(id!==undefined&&(!project||!Number.isSafeInteger(id)||id<=0))return null;
  const scope=project?base+'/'+encodeURIComponent(project):base;
  return id===undefined?scope:scope+'/_workitems/edit/'+id;
}
export function issueTargetUrl(item: WorkItem, site = '') {
  if(item.source==='github'){
    const ref=item.github;if(!ref||!githubRepositoryUrl(ref.owner,ref.repo)&&ref.kind!=='draft')return null;
    if(ref.kind==='draft')return /^[A-Za-z0-9-]+$/.test(ref.owner)&&typeof ref.projectNumber==='number'&&Number.isSafeInteger(ref.projectNumber)&&ref.projectNumber>0?'https://github.com/orgs/'+encodeURIComponent(ref.owner)+'/projects/'+ref.projectNumber:null;
    return Number.isSafeInteger(ref.number)&&ref.number>0?githubRepositoryUrl(ref.owner,ref.repo)+'/'+(ref.kind==='pull'?'pull':'issues')+'/'+ref.number:null;
  }
  return item.source==='ado' ? item.ado?adoTargetUrl(item.ado.org,item.ado.project,item.ado.id):null : jiraTargetUrl(site,'issue',item.key);
}
export function githubRepositoryUrl(owner:string,repo:string):string|null {return /^[A-Za-z0-9-]{1,100}$/.test(owner)&&/^[A-Za-z0-9_.-]{1,100}$/.test(repo)&&!['.','..'].includes(repo)?'https://github.com/'+encodeURIComponent(owner)+'/'+encodeURIComponent(repo):null;}
export function resourceTargetUrl(site: string, action: ExplorerAction, row: ExplorerRow) {
  if(row.action==='project')return jiraTargetUrl(site,'project',row.target??'');
  if(row.action==='board')return jiraTargetUrl(site,'board',row.target??'');
  if(row.action==='sprint')return jiraTargetUrl(site,'sprint',row.target??'');
  if(row.action==='children')return jiraTargetUrl(site,'issue',row.target??'');
  if(action==='releases'&&numeric.test(row.id))return jiraTargetUrl(site,'query','fixVersion = '+row.id);
  return null;
}
