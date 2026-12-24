import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { JiraRequestError, jiraFetch, openClient } from "../src/lib/jira.ts";
import { syncStep } from "../src/lib/sync-worker.ts";
import { SyncStore, syncScope, type SyncState } from "../src/lib/sync-store.ts";
import { auditLocal, compareKeys } from "../src/lib/sync-audit.ts";
import type { LiveSession, WorkItem } from "../src/lib/types";

const directory = process.env.FOLIO_DATA_DIR || path.join(process.cwd(), "data");
const accounts = (JSON.parse(fs.readFileSync(path.join(directory, "folio.json"), "utf8")) as { accounts: { id: string; jira: Omit<LiveSession, "mode"> | null }[] }).accounts.filter((account) => account.jira);
if (accounts.length !== 1) throw new Error("Audit requires exactly one connected Jira account. Select the intended account before running.");
const account = accounts[0];
const auth: LiveSession = { mode: "live", ...account.jira! };
const client = await openClient(auth);
const base = "/rest/api/" + (client.product === "cloud" ? "3" : "2");
const store = new SyncStore();
const scope = syncScope(account.id, auth);
const existing = store.state(scope);
if (existing && ["issues", "details"].includes(existing.phase)) throw new Error("A sync is already in progress. Finish or pause it before starting a separate audit.");
store.configure(scope, account.id, existing?.enabled ?? false, true);
const lease = randomUUID();
const claimed = store.db.prepare("UPDATE scopes SET lease=?,lease_until=? WHERE scope=? AND lease_until<? RETURNING state").get(lease, Date.now() + 180000, scope, Date.now());
if (!claimed) throw new Error("Another worker holds this account's sync lease.");
const state = JSON.parse(String(claimed.state)) as SyncState;
const enabledBefore = existing?.enabled ?? false;
state.enabled = enabledBefore;
const output = path.join(directory, "audits");
fs.mkdirSync(output, { recursive: true, mode: 0o700 });
const started = new Date().toISOString();
let requestCount = 0;
let active = true;
let fieldCache: unknown;
async function read(resource: string, fresh = false): Promise<unknown> {
  if (!fresh && resource === base + "/field" && fieldCache) return fieldCache;
  for (let attempt = 0; ; attempt++) {
    requestCount++;
    try {
      const value = await jiraFetch(auth.site, resource, client.authorization);
      if (resource === base + "/field") fieldCache = value;
      return value;
    } catch (cause) {
      if (attempt >= 3 || !(cause instanceof JiraRequestError) || ![0, 429, 502, 503, 504].includes(cause.status)) throw cause;
      await new Promise((resolve) => setTimeout(resolve, Math.max(cause.retryAfterMs ?? 0, 1000 * 2 ** attempt)));
    }
  }
}
function saveCheckpoint(apply: () => void = () => {}) {
  store.transaction(() => {
    apply();
    const updated = store.db.prepare("UPDATE scopes SET state=?,due=?,lease_until=? WHERE scope=? AND lease=?")
      .run(JSON.stringify(state), state.enabled ? state.nextRun : Number.MAX_SAFE_INTEGER, Date.now() + 180000, scope, lease).changes;
    if (!updated) throw new Error("Audit lease was lost.");
  });
}
const heartbeat = setInterval(() => {
  store.heartbeat();
  const updated = store.db.prepare("UPDATE scopes SET lease_until=? WHERE scope=? AND lease=?").run(Date.now() + 180000, scope, lease).changes;
  if (!updated) active = false;
}, 30000);
async function keysFromJira() {
  const keys: string[] = [], pages: { start: string; returned: number; total: number | null; next: string | null }[] = [];
  let cursor = "";
  const seen = new Set<string>();
  while (true) {
    if (seen.has(cursor)) throw new Error("Independent verification repeated a cursor.");
    seen.add(cursor);
    const params = new URLSearchParams({ jql: "ORDER BY key ASC", maxResults: "200", fields: "key" });
    if (client.product === "cloud") { if (cursor) params.set("nextPageToken", cursor); } else params.set("startAt", cursor || "0");
    const raw = await read(base + "/search" + (client.product === "cloud" ? "/jql" : "") + "?" + params) as { issues?: { key: string }[]; total?: number; nextPageToken?: string; isLast?: boolean; startAt?: number };
    const batch = raw.issues ?? [];
    if (client.product === "server" && raw.startAt !== Number(cursor || 0)) throw new Error("Independent verification received the wrong offset.");
    keys.push(...batch.map((issue) => issue.key));
    const next = client.product === "cloud" ? raw.isLast === true ? null : raw.nextPageToken ?? null : typeof raw.total === "number" && Number(cursor || 0) + batch.length < raw.total ? String(Number(cursor || 0) + batch.length) : null;
    if (next && !batch.length) throw new Error("Independent verification encountered an empty nonterminal page.");
    if (client.product === "cloud" && !next && raw.isLast !== true) throw new Error("Independent verification cannot establish the final page.");
    if (client.product === "server" && !next && (typeof raw.total !== "number" || new Set(keys).size !== raw.total)) throw new Error("Independent count and key enumeration do not match.");
    pages.push({ start: cursor, returned: batch.length, total: raw.total ?? null, next });
    if (!next) break;
    cursor = next;
  }
  return { keys, pages, at: new Date().toISOString() };
}
try {
  const server = await read(base + "/serverInfo") as { version?: string; deploymentType?: string };
  const before = await keysFromJira();
  console.log(JSON.stringify({ phase: "baseline", accessibleIssues: new Set(before.keys).size, verificationPages: before.pages.length, version: server.version }));
  while (state.phase === "idle" || state.phase === "issues") {
    if (!active) throw new Error("Audit lease was lost.");
    const apply = await syncStep(store, state, read, client.product);
    saveCheckpoint(apply);
    console.log(JSON.stringify({ phase: "issues", collected: state.issueCount }));
  }
  const issues = store.all<WorkItem>(scope, state.generation, "issue");
  let index = 0, completed = 0, lastLog = Date.now();
  // Bounded read-only concurrency; each issue's detail pages remain sequential.
  const results = await Promise.allSettled(Array.from({ length: 6 }, async () => {
    while (active) {
      const issue = issues[index++]; if (!issue) return;
      const local: SyncState = { ...state, phase: "details", detailKey: issue.key, kind: "history", lastKey: "" };
      while (local.detailKey) {
        if (!active) return;
        const apply = await syncStep(store, local, read, client.product);
        store.transaction(apply);
      }
      completed++; state.detailCount = completed;
      saveCheckpoint();
      if (completed === issues.length || Date.now() - lastLog >= 10000) {
        lastLog = Date.now();
        console.log(JSON.stringify({ phase: "details", completed, total: issues.length, requests: requestCount }));
      }
    }
  }));
  const failure = results.find((result) => result.status === "rejected");
  if (failure?.status === "rejected") throw failure.reason;
  if (!active || completed !== issues.length) throw new Error("Not all issue detail tasks finished.");
  // Verify the connection was not changed while collecting this account's data.
  const current = (JSON.parse(fs.readFileSync(path.join(directory, "folio.json"), "utf8")) as { accounts: { id: string; jira: Omit<LiveSession, "mode"> | null }[] }).accounts.find((item) => item.id === account.id)?.jira;
  if (!current || syncScope(account.id, { mode: "live", ...current }) !== scope) throw new Error("The Jira connection changed during the audit.");
  state.lastKey = issues.at(-1)?.key ?? "";
  state.detailKey = "";
  while (state.published !== state.generation) {
    if (!active) throw new Error("Audit lease was lost.");
    const apply = await syncStep(store, state, read, client.product);
    saveCheckpoint(apply);
    const progress = store.get<{ index: number; jobs: unknown[] }>(scope, state.generation, "configuration", "progress");
    if (progress) console.log(JSON.stringify({ phase: "configuration", completed: progress.index, total: progress.jobs.length }));
  }
  const after = await keysFromJira();
  const local = auditLocal(store, scope);
  const probes: { resource: string; status: number; note?: string }[] = [];
  const first = issues[0]?.key;
  for (const [resource, endpoint] of [
    ["fields", base + "/field"], ["projects", base + "/project"],
    ["boards", "/rest/agile/1.0/board?maxResults=1"],
    ...(first ? [["dedicatedChangelogEndpoint", base + "/issue/" + first + "/changelog?maxResults=1"]] : []),
  ]) {
    try { await read(endpoint, true); probes.push({ resource, status: 200 }); }
    catch (cause) { probes.push({ resource, status: cause instanceof JiraRequestError ? cause.status : 0, note: cause instanceof JiraRequestError && cause.status === 404 ? "Not available at this endpoint; this does not prove permission denial." : "Request did not succeed." }); }
  }
  let sampleFields: { sampledIssues: number; returnedFields: string[]; notRequestedInSync: string[] } | null = null;
  if (first) {
    const raw = await read(base + "/issue/" + first + "?fields=*all") as { fields?: Record<string, unknown> };
    const returned = Object.keys(raw.fields ?? {});
    sampleFields = { sampledIssues: 1, returnedFields: returned, notRequestedInSync: returned.filter((id) => !local.fields.requestedFieldIds.includes(id)) };
  }
  const report = {
    auditedAt: new Date().toISOString(), startedAt: started, site: auth.site, version: server.version, product: client.product,
    countsBefore: { count: new Set(before.keys).size, pages: before.pages, at: before.at },
    countsAfter: { count: new Set(after.keys).size, pages: after.pages, at: after.at },
    keyComparison: compareKeys(issues.map((issue) => issue.key), after.keys),
    changedDuringAudit: compareKeys(before.keys, after.keys), local, probes, sampleFields,
    requests: requestCount,
    caveats: ["This compares only issues visible to the connected account; hidden issues cannot be enumerated.", "Jira can change during collection. Counts and resource totals are observations at their recorded times.", "Dedicated Data Center changelog pagination is probed separately; expanded histories are verified against reported totals.", "The field-value presence probe covers one issue; catalog-to-request comparison covers all advertised field definitions."],
  };
  const stamp = report.auditedAt.replace(/[:.]/g, "-");
  fs.writeFileSync(path.join(output, stamp + ".json"), JSON.stringify(report, null, 2), { mode: 0o600 });
  fs.writeFileSync(path.join(output, "latest.json"), JSON.stringify(report, null, 2), { mode: 0o600 });
  const lines = [
    "# Live Jira coverage audit", "", "Audited: " + report.auditedAt, "",
    "Jira version: " + server.version, "",
    "| Check | Result |", "|---|---|",
    "| Accessible issues before / after | " + report.countsBefore.count + " / " + report.countsAfter.count + " |",
    "| Synced issues | " + local.pagination.storedIssues + " |",
    "| Exact key-set match after sync | " + report.keyComparison.sameKeys + " |",
    "| Issue page chain verified | " + local.pagination.verified + " (" + local.pagination.pages + " pages) |",
    ...local.resources.map((row) => "| " + row.kind + " complete | " + row.completeIssues + "/" + row.issues + " issues; " + row.storedEntries + " stored entries; " + row.gaps.length + " gaps |"),
    "| Field definitions not collected in sync | " + local.fields.notCollected.length + "/" + local.fields.catalogCount + " |",
    "| Full descriptions | " + local.fields.fullDescriptions + "; " + local.fields.descriptionsLongerThan180 + " longer than 180 characters; " + local.fields.descriptionMismatches.length + " content mismatches |",
    "| Catalog fields returned | " + local.fields.returnedDefinitionCount + "/" + local.fields.catalogCount + " |",
    "| Populated custom-field definitions | " + local.fields.populatedCustomDefinitions + "/" + local.fields.customDefinitions + " |",
    "| Attachment metadata records | " + local.fields.attachments + " |",
    "| Configuration resources | " + local.fields.configuration.captured + "; " + local.fields.configuration.gaps.length + " unavailable |",
    "| Worklog duration mismatches | " + local.timeReconciliation.mismatches.length + " of " + local.timeReconciliation.checkedIssues + " checked issues |",
    "", "## Field and resource limits", "",
    ...local.fields.limitations.map((line) => "- " + line),
    "- " + local.timeReconciliation.caveat,
    ...probes.filter((probe) => probe.status !== 200).map((probe) => "- " + probe.resource + ": HTTP " + probe.status + ". " + probe.note),
    "", "## Detail gaps", "",
    ...local.resources.flatMap((resource) => resource.gaps.map((gap) => "- " + resource.kind + " " + gap.key + ": " + gap.reason + " Stored " + gap.stored + "; Jira reported " + gap.expected + ".")),
    "", "## Fields not collected by sync", "",
    ...local.fields.notCollected.map((field) => "- " + field.id + ": " + field.name),
    "", "## Field definitions not returned by Jira", "",
    ...local.fields.definitionsNotReturned.map((field) => "- " + field.id + ": " + field.name),
    "", "## Unavailable configuration", "",
    ...local.fields.configuration.gaps.map((gap) => "- " + gap.kind + " " + gap.key + ": HTTP " + gap.status),
    "", "Full receipts, counts, key differences, field IDs, and probe evidence are in latest.json.",
  ];
  fs.writeFileSync(path.join(output, "latest.md"), lines.join("\n") + "\n", { mode: 0o600 });
  state.enabled = enabledBefore;
  store.checkpoint(state, lease);
  console.log(JSON.stringify({ phase: "complete", count: local.pagination.storedIssues, exactMatch: report.keyComparison.sameKeys, pageChainVerified: local.pagination.verified, resources: local.resources.map(({ kind, completeIssues, storedEntries, gaps }) => ({ kind, completeIssues, storedEntries, gaps: gaps.length })), fieldsOutsideSync: local.fields.notCollected.length, expansion: { returnedFields: local.fields.returnedDefinitionCount, fullDescriptions: local.fields.fullDescriptions, customFieldsWithValues: local.fields.populatedCustomDefinitions, attachments: local.fields.attachments, configuration: local.fields.configuration }, report: path.join(output, "latest.md") }));
} catch (cause) {
  state.enabled = enabledBefore;
  state.error = cause instanceof Error ? cause.message : "Audit failed.";
  try { store.checkpoint(state, lease); } catch { /* Preserve original failure. */ }
  console.error(JSON.stringify({ phase: "failed", error: state.error, issues: state.issueCount, details: state.detailCount }));
  process.exitCode = 1;
} finally {
  clearInterval(heartbeat); store.close();
}
