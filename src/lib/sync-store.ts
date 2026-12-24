import { DatabaseSync } from "node:sqlite";
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { LiveSession, WorkItem } from "./types";
import { cycleDays, issueReport, type HistoryEntry } from "./workspace-model.ts";

export type ResourceKind = "history" | "worklogs" | "comments";
export type SyncState = {
  scope: string; owner: string; enabled: boolean; phase: "idle" | "issues" | "details" | "error";
  generation: string; published: string; cursor: string; seen: string[]; lastKey: string; detailKey: string; kind: ResourceKind;
  startedAt: string | null; completedAt: string | null; nextRun: number; attempts: number;
  issueCount: number; detailCount: number; error: string; categories: Record<string, string>;
};
export type ResourceState = { complete: boolean; error: string; cursor: string; seen: string[]; total: number | null };
export function syncScope(owner: string, auth: LiveSession) {
  return createHash("sha256").update(JSON.stringify([owner, auth.site, auth.email, auth.token])).digest("hex");
}
export class SyncStore {
  db: DatabaseSync;
  constructor(file = path.join(process.env.FOLIO_DATA_DIR || path.join(process.cwd(), "data"), "sync.sqlite")) {
    if (file !== ":memory:") { fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 }); }
    this.db = new DatabaseSync(file);
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS scope_owners(scope TEXT PRIMARY KEY, owner TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS deleted_owners(owner TEXT PRIMARY KEY);
      CREATE TABLE IF NOT EXISTS scopes(scope TEXT PRIMARY KEY, owner TEXT NOT NULL, state TEXT NOT NULL, due INTEGER NOT NULL, lease TEXT, lease_until INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS objects(scope TEXT NOT NULL, generation TEXT NOT NULL, kind TEXT NOT NULL, key TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY(scope,generation,kind,key));
      CREATE TABLE IF NOT EXISTS snapshots(scope TEXT NOT NULL, at TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY(scope,at));
      CREATE INDEX IF NOT EXISTS resource_lookup ON objects(scope,generation,kind,json_extract(body, '$.issue'));
      CREATE TABLE IF NOT EXISTS worker(id INTEGER PRIMARY KEY, heartbeat INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS writes(scope TEXT NOT NULL, id TEXT NOT NULL, payload TEXT NOT NULL, state TEXT NOT NULL, body TEXT, PRIMARY KEY(scope,id));
    `);
    if (file !== ":memory:") for (const suffix of ["", "-wal", "-shm"]) { if (fs.existsSync(file + suffix)) fs.chmodSync(file + suffix, 0o600); }
  }
  close() { this.db.close(); }
  registerOwner(scope: string, owner: string) {
    if (this.db.prepare("SELECT owner FROM deleted_owners WHERE owner=?").get(owner)) throw new Error("This account has been deleted.");
    this.db.prepare("INSERT OR REPLACE INTO scope_owners VALUES(?,?)").run(scope, owner);
  }
  state(scope: string): SyncState | null {
    const row = this.db.prepare("SELECT state FROM scopes WHERE scope=?").get(scope);
    return row ? JSON.parse(String(row.state)) as SyncState : null;
  }
  configure(scope: string, owner: string, enabled: boolean, restart = false) {
    return this.transaction(() => this.configureInside(scope, owner, enabled, restart));
  }
  private configureInside(scope: string, owner: string, enabled: boolean, restart = false) {
    this.registerOwner(scope, owner);
    const previous = this.state(scope);
    // A leased job owns its checkpoint until released; configuration must not race it.
    const leased = this.db.prepare("SELECT lease_until FROM scopes WHERE scope=?").get(scope);
    if (leased && Number(leased.lease_until) > Date.now()) throw new Error("A sync step is running. Try again in a moment.");
    const state: SyncState = previous ?? {
      scope, owner, enabled, phase: "idle", generation: "", published: "", cursor: "", seen: [], lastKey: "", detailKey: "", kind: "history",
      startedAt: null, completedAt: null, nextRun: Date.now(), attempts: 0, issueCount: 0, detailCount: 0, error: "", categories: {},
    };
    state.enabled = enabled;
    if (restart && ["idle", "error"].includes(state.phase)) { state.phase = "idle"; state.error = ""; state.nextRun = Date.now(); }
    this.db.prepare("INSERT INTO scopes(scope,owner,state,due) VALUES(?,?,?,?) ON CONFLICT(scope) DO UPDATE SET state=excluded.state,due=excluded.due")
      .run(scope, owner, JSON.stringify(state), enabled ? state.nextRun : Number.MAX_SAFE_INTEGER);
    return state;
  }
  claim(now = Date.now()) {
    const lease = randomUUID();
    const row = this.db.prepare("UPDATE scopes SET lease=?,lease_until=? WHERE scope=(SELECT scope FROM scopes WHERE due<=? AND lease_until<? ORDER BY due LIMIT 1) AND lease_until<? RETURNING state")
      .get(lease, now + 180000, now, now, now);
    return row ? { lease, state: JSON.parse(String(row.state)) as SyncState } : null;
  }
  checkpoint(state: SyncState, lease: string) {
    const changes = this.db.prepare("UPDATE scopes SET state=?,due=?,lease=NULL,lease_until=0 WHERE scope=? AND lease=?")
      .run(JSON.stringify(state), state.enabled ? state.nextRun : Number.MAX_SAFE_INTEGER, state.scope, lease).changes;
    if (!changes) throw new Error("Sync lease expired.");
  }
  transaction<T>(fn: () => T): T {
    this.db.exec("BEGIN IMMEDIATE");
    try { const value = fn(); this.db.exec("COMMIT"); return value; } catch (error) { this.db.exec("ROLLBACK"); throw error; }
  }
  put(scope: string, generation: string, kind: string, key: string, body: unknown) {
    this.db.prepare("INSERT OR REPLACE INTO objects VALUES(?,?,?,?,?)").run(scope, generation, kind, key, JSON.stringify(body));
  }
  get<T>(scope: string, generation: string, kind: string, key: string): T | null {
    const row = this.db.prepare("SELECT body FROM objects WHERE scope=? AND generation=? AND kind=? AND key=?").get(scope, generation, kind, key);
    return row ? JSON.parse(String(row.body)) as T : null;
  }
  all<T>(scope: string, generation: string, kind: string): T[] {
    return this.db.prepare("SELECT body FROM objects WHERE scope=? AND generation=? AND kind=? ORDER BY key").all(scope, generation, kind).map((row) => JSON.parse(String(row.body)) as T);
  }
  nextIssue(scope: string, generation: string, lastKey: string): WorkItem | null {
    const row = this.db.prepare("SELECT body FROM objects WHERE scope=? AND generation=? AND kind='issue' AND key>? ORDER BY key LIMIT 1").get(scope, generation, lastKey);
    return row ? JSON.parse(String(row.body)) as WorkItem : null;
  }
  count(scope: string, generation: string, kind: string) {
    return Number(this.db.prepare("SELECT COUNT(*) AS n FROM objects WHERE scope=? AND generation=? AND kind=?").get(scope, generation, kind)?.n ?? 0);
  }
  entries<T>(scope: string, generation: string, kind: string, issue: string) {
    return this.db.prepare("SELECT body FROM objects WHERE scope=? AND generation=? AND kind=? AND json_extract(body, '$.issue')=? ORDER BY key").all(scope, generation, kind, issue).map((row) => (JSON.parse(String(row.body)) as { entry: T }).entry);
  }
  resourceCount(scope: string, generation: string, kind: string, issue: string) {
    return Number(this.db.prepare("SELECT COUNT(*) AS n FROM objects WHERE scope=? AND generation=? AND kind=? AND json_extract(body, '$.issue')=?").get(scope, generation, kind, issue)?.n ?? 0);
  }
  resourcePage<T>(scope: string, generation: string, kind: string, issue: string, page: number) {
    return this.db.prepare("SELECT body FROM objects WHERE scope=? AND generation=? AND kind=? AND json_extract(body, '$.issue')=? ORDER BY key LIMIT 100 OFFSET ?").all(scope, generation, kind, issue, page * 100).map((row) => (JSON.parse(String(row.body)) as { entry: T }).entry);
  }
  issuePage(scope: string, generation: string, project: string, page: number) {
    return this.db.prepare("SELECT body FROM objects WHERE scope=? AND generation=? AND kind='issue' AND (?='' OR json_extract(body,'$.projectKey')=?) ORDER BY key LIMIT 100 OFFSET ?").all(scope, generation, project, project, page * 100).map((row) => JSON.parse(String(row.body)) as WorkItem);
  }
  heartbeat() { this.db.prepare("INSERT OR REPLACE INTO worker VALUES(1,?)").run(Date.now()); }
  workerAlive() { return Date.now() - Number(this.db.prepare("SELECT heartbeat FROM worker WHERE id=1").get()?.heartbeat ?? 0) < 180000; }
  snapshots(scope: string): ({ at: string } & Record<string, unknown>)[] {
    return this.db.prepare("SELECT at,body FROM snapshots WHERE scope=? ORDER BY at").all(scope).map((row) => ({ at: String(row.at), ...JSON.parse(String(row.body)) as Record<string, unknown> }));
  }
  report(scope: string, project = "") {
    const state = this.state(scope);
    if (!state?.published) return null;
    const cached = this.get<ReturnType<typeof aggregate>>(scope, state.published, "report", project);
    if (cached) return cached;
    const issues = this.all<WorkItem>(scope, state.published, "issue").filter((issue) => !project || issue.projectKey === project);
    return aggregate(this, state, issues);
  }
  publish(state: SyncState) {
    const issues = this.all<WorkItem>(state.scope, state.generation, "issue");
    state.published = state.generation;
    const lastSnapshot = this.db.prepare("SELECT MAX(at) AS at FROM snapshots WHERE scope=?").get(state.scope)?.at;
    state.completedAt = new Date(Math.max(Date.now(), lastSnapshot ? Date.parse(String(lastSnapshot)) + 1 : 0)).toISOString();
    state.phase = "idle"; state.nextRun = Date.now() + 15 * 60000; state.error = ""; state.attempts = 0;
    const summarize = (items: WorkItem[]) => {
      const report = issueReport(items, new Date(state.completedAt!));
      return { issues: items.length, open: report.groups.reduce((sum, [, g]) => sum + g.open, 0), overdue: report.groups.reduce((sum, [, g]) => sum + g.overdue, 0), done: report.groups.reduce((sum, [, g]) => sum + g.done, 0) };
    };
    const byProject = Object.fromEntries([...new Set(issues.map((issue) => issue.projectKey))].map((key) => [key, summarize(issues.filter((issue) => issue.projectKey === key))]));
    this.db.prepare("INSERT OR REPLACE INTO snapshots VALUES(?,?,?)").run(state.scope, state.completedAt, JSON.stringify({ ...summarize(issues), byProject, startedAt: state.startedAt }));
    this.put(state.scope, state.generation, "report", "", aggregate(this, state, issues));
    for (const key of Object.keys(byProject)) this.put(state.scope, state.generation, "report", key, aggregate(this, state, issues.filter((issue) => issue.projectKey === key)));
    // Published generations replace the accessible set, removing issues no longer returned.
    this.db.prepare("DELETE FROM objects WHERE scope=? AND generation<>?").run(state.scope, state.generation);
  }
}
export function aggregate(store: SyncStore, state: SyncState, issues: WorkItem[]) {
  const report = issueReport(issues, new Date(state.completedAt ?? Date.now()));
  const categories = state.categories;
  const cycles: number[] = [];
  let completeHistory = 0, completeWorklogs = 0, completeComments = 0;
  const inProgress = Object.keys(categories).filter((key) => categories[key] === "indeterminate");
  for (const issue of issues) {
    if (store.get<ResourceState>(state.scope, state.published, "history-state", issue.key)?.complete) {
      completeHistory++;
      const cycle = cycleDays(issue, store.entries<HistoryEntry>(state.scope, state.published, "history", issue.key), inProgress); if (cycle !== null) cycles.push(cycle);
    }
    if (store.get<ResourceState>(state.scope, state.published, "worklogs-state", issue.key)?.complete) completeWorklogs++;
    if (store.get<ResourceState>(state.scope, state.published, "comments-state", issue.key)?.complete) completeComments++;
  }
  return {
    at: state.completedAt, startedAt: state.startedAt, count: issues.length, projects: [...new Set(issues.map((issue) => issue.projectKey))].sort(),
    workload: report.groups.map(([name, values]) => ({ name, ...values })),
    daily: report.days.map(([day, values]) => ({ day, ...values })),
    byProject: [...new Set(issues.map((issue) => issue.projectKey))].map((key) => {
      const items = issues.filter((issue) => issue.projectKey === key);
      return { key, total: items.length, open: items.filter((issue) => issue.statusCategory !== "done").length, done: items.filter((issue) => issue.statusCategory === "done").length };
    }),
    history: { complete: completeHistory, worklogs: completeWorklogs, comments: completeComments, total: issues.length },
    cycleDays: cycles.length ? cycles.reduce((a, b) => a + b, 0) / cycles.length : null, cycleCount: cycles.length,
    hours: { estimated: issues.reduce((sum, issue) => sum + (issue.estimateSeconds ?? 0), 0) / 3600, logged: issues.reduce((sum, issue) => sum + (issue.spentSeconds ?? 0), 0) / 3600, remaining: issues.reduce((sum, issue) => sum + (issue.remainingSeconds ?? 0), 0) / 3600 },
  };
}
export type FullReport = NonNullable<ReturnType<SyncStore["report"]>>;
