import type { WorkItem } from './types';
import { sourceIdentity } from './sources.ts';
import { ATTENTION_THRESHOLD, scoreItem } from './insights.ts';

export type WorkLens = 'attention' | 'all' | 'active' | 'overdue' | 'blocked' | 'due' | 'stale' | 'no-date' | 'later' | 'today' | 'soon';
export type WorkGrouping = 'none' | 'source' | 'project' | 'assignee';
const DAY = 86_400_000;
const dayOf = (value: string) => Date.parse(value.slice(0, 10) + 'T00:00:00Z');
const unique = (items: WorkItem[]) => [...new Map(items.map(item => [sourceIdentity(item), item])).values()];

/** Mutually exclusive deadline buckets, measured against the snapshot's UTC date. */
export function dueBucket(item: WorkItem, now: Date): 'closed' | 'overdue' | 'today' | 'soon' | 'later' | 'no-date' {
  if (item.statusCategory === 'done') return 'closed';
  if (!item.due || !Number.isFinite(dayOf(item.due))) return 'no-date';
  const days = Math.round((dayOf(item.due) - dayOf(now.toISOString())) / DAY);
  return days < 0 ? 'overdue' : days === 0 ? 'today' : days <= 7 ? 'soon' : 'later';
}
export function isBlockedWork(item: WorkItem) {
  return item.statusCategory !== 'done' && /block|impediment|on hold|stuck/i.test([item.status, ...item.labels].join(' '));
}
export function matchesWorkLens(item: WorkItem, lens: WorkLens, now: Date) {
  if (lens === 'all') return item.statusCategory !== 'done';
  if (item.statusCategory === 'done') return false;
  const bucket = dueBucket(item, now);
  switch(lens) {
    case 'active': return item.statusCategory === 'indeterminate';
    case 'overdue': return bucket === 'overdue';
    case 'blocked': return isBlockedWork(item);
    case 'due': return bucket === 'today' || bucket === 'soon';
    case 'stale': return item.statusCategory === 'indeterminate' && Number.isFinite(Date.parse(item.updated)) && now.getTime() - Date.parse(item.updated) >= 7 * DAY;
    case 'today': case 'soon': case 'later': case 'no-date': return bucket === lens;
    default: return isBlockedWork(item) || bucket === 'overdue' || scoreItem(item, now).score >= ATTENTION_THRESHOLD;
  }
}
export function summarizeWork(items: WorkItem[], completed: WorkItem[], now: Date) {
  const open = unique(items).filter(item => item.statusCategory !== 'done');
  const done = unique(completed).filter(item => item.statusCategory === 'done' && !!item.resolved && Number.isFinite(Date.parse(item.resolved)) && Date.parse(item.resolved) <= now.getTime() && Date.parse(item.resolved) >= dayOf(now.toISOString()) - 13 * DAY);
  const counts = Object.fromEntries((['attention','all','active','overdue','blocked','due','stale','no-date','later','today','soon'] as const).map(lens => [lens, open.filter(item => matchesWorkLens(item, lens, now)).length])) as Record<WorkLens,number>;
  return { open, done, counts, todo: open.filter(item => item.statusCategory === 'new').length, other: open.filter(item => item.statusCategory === 'undefined').length,
    deadlines: (['overdue','today','soon','later','no-date'] as const).map(id => ({ id, count: open.filter(item => dueBucket(item, now) === id).length })),
    unknownResolution: unique(completed).filter(item => item.statusCategory === 'done' && (!item.resolved || !Number.isFinite(Date.parse(item.resolved)))).length };
}
/** A partition of current open work. Blocked items appear once, outside their workflow category. */
export function openWorkDistribution(items: WorkItem[]) {
  const counts = {todo:0,active:0,blocked:0,other:0};
  for (const item of unique(items)) {
    if(item.statusCategory === 'done')continue;
    if(isBlockedWork(item))counts.blocked++;
    else if(item.statusCategory === 'new')counts.todo++;
    else if(item.statusCategory === 'indeterminate')counts.active++;
    else counts.other++;
  }
  return [
    {id:'todo',name:'To do',value:counts.todo,color:'var(--chart-todo)'},
    {id:'active',name:'In progress',value:counts.active,color:'var(--chart-active)'},
    {id:'blocked',name:'Blocked',value:counts.blocked,color:'var(--chart-danger)'},
    {id:'other',name:'Other open states',value:counts.other,color:'var(--chart-review)'},
  ];
}
/** Explicit source+org project identity prevents unrelated projects being merged. */
export function groupWork(items: WorkItem[], grouping: WorkGrouping) {
  const groups = new Map<string,{ id:string; title:string; context:string; source: 'jira'|'ado'|'github'|null; project:string; org:string; items:WorkItem[] }>();
  for(const item of unique(items)) {
    const source = item.source ?? 'jira';
    const org = source === 'ado' ? item.ado?.org ?? '' : source === 'github' ? item.github?.owner ?? '' : '';
    const id = grouping === 'project' ? JSON.stringify([source,org,item.projectKey]) : grouping === 'source' ? JSON.stringify([source,org]) : grouping === 'assignee' ? item.assignee ?? 'Unassigned' : 'all';
    const title = grouping === 'project' ? item.projectName || item.projectKey : grouping === 'source' ? source === 'ado' ? 'Azure DevOps' : source === 'github' ? 'GitHub' : 'Jira' : grouping === 'assignee' ? item.assignee ?? 'Unassigned' : 'All issues';
    const row = groups.get(id) ?? {id,title,context:grouping === 'project' ? [org,item.projectKey].filter(Boolean).join(' · ') : grouping === 'source' ? org : '',source:grouping === 'project'||grouping === 'source'?source:null,project:grouping === 'project'?item.projectKey:'',org,items:[]};
    row.items.push(item);groups.set(id,row);
  }
  return [...groups.values()].sort((a,b) => b.items.length-a.items.length || a.title.localeCompare(b.title));
}
