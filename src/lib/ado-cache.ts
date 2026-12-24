import { createHash } from 'node:crypto';
import type { WorkItem } from './types';
import { ReadCache } from './read-cache.ts';
const cache = new ReadCache<WorkItem[]>(120_000,15*60_000,1000);
const accountKey = (id: string) => createHash('sha256').update(id).digest('hex');
export function clearAdoCache(accountId: string) { cache.clear(accountKey(accountId) + ':'); }
export async function cachedMyItems(accountId: string, org: string, tag: string, load: () => Promise<WorkItem[]>, now = Date.now(), fresh = false,includeClosed=false) {
  const key = accountKey(accountId) + ':' + org + ':' + tag+':'+includeClosed;
  const result = await cache.read(key,load,{now,fresh});
  return {items:result.value,fetchedAt:result.fetchedAt,stale:result.stale,error:result.error};
}
