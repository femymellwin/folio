import type { DashboardData, WorkItem, SourceId } from './types';
export type SourceFilter = 'all' | SourceId;
export const SOURCE_IDS:SourceId[] = ['jira','ado','github'];
export const sourceLabel=(source:SourceFilter)=>({all:'All sources',jira:'Jira',ado:'Azure DevOps',github:'GitHub'}[source]);
export function connectedSources(data:DashboardData) { return SOURCE_IDS.filter(source=>source==='jira'?(data.sources?.jira??true):!!data.sources?.[source]); }
export function matchesSource(item: WorkItem, source: SourceFilter) { return source === 'all' || (item.source ?? 'jira') === source; }
export function sourceIdentity(item: WorkItem) { if(item.source==='github')return `github:${item.github?.owner}/${item.github?.repo}:${item.github?.kind==='draft'?item.github.itemId:item.github?.number??item.key}`; return item.source === 'ado' ? `ado:${item.ado?.org}:${item.ado?.id ?? item.key}` : `jira:${item.key}`; }
export function filterDashboard(data: DashboardData, source: SourceFilter): DashboardData {
  const select = (items: WorkItem[]) => items.filter(item => matchesSource(item, source));
  return { ...data, issues: select(data.issues), waiting: select(data.waiting), watching: select(data.watching), shipped: select(data.shipped), library: select(data.library) };
}
