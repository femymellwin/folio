import { createHash } from "node:crypto";
import { ReadCache } from "./read-cache.ts";
import type { DashboardData, LiveSession } from "./types";
const cache = new ReadCache<DashboardData>(60_000);
const owner = (account: string) => createHash("sha256").update(account).digest("hex") + ":";
export function clearJiraCache(account: string) { cache.clear(owner(account)); }
export function cachedJiraDashboard(account: string, auth: LiveSession, load: () => Promise<DashboardData>, fresh = false,includeClosed=false) {
  const scope = createHash("sha256").update(JSON.stringify([auth.site, auth.email, auth.token,includeClosed])).digest("hex");
  return cache.read(owner(account) + scope, load, { fresh });
}
