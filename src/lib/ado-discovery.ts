import { AdoError, assertOrg, listProjects, type AdoTransport } from './ado.ts';
export type OrgCheck = { org: string; state: 'reachable' | 'denied' | 'empty' | 'unavailable'; projectCount: number; firstProject?: string; checkedAt: string };
/** Bounded fan-out, preserving input order and individual failures. */
export async function mapConcurrent<T, R>(values: T[], limit: number, work: (value: T, index: number) => Promise<R>): Promise<PromiseSettledResult<R>[]> {
  if (!Number.isInteger(limit) || limit < 1) throw new Error('Concurrency must be a positive integer.');
  const results: PromiseSettledResult<R>[] = new Array(values.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, values.length) }, async () => {
    while (next < values.length) { const index = next++; try { results[index] = { status: 'fulfilled', value: await work(values[index], index) }; } catch (reason) { results[index] = { status: 'rejected', reason }; } }
  }));
  return results;
}
export async function discoverOrganizations(get: AdoTransport, candidates: string[], now = new Date()): Promise<OrgCheck[]> {
  const orgs = [...new Set(candidates.map(assertOrg))];
  const results = await mapConcurrent(orgs, 4, async (org): Promise<OrgCheck> => {
    try { const projects = await listProjects(get, org); return { org, state: projects.length ? 'reachable' : 'empty', projectCount: projects.length, firstProject: projects[0]?.name, checkedAt: now.toISOString() }; }
    catch (error) { return { org, state: error instanceof AdoError && [401, 403].includes(error.status) ? 'denied' : 'unavailable', projectCount: 0, checkedAt: now.toISOString() }; }
  });
  return results.flatMap((result) => result.status === 'fulfilled' ? [result.value] : []);
}
