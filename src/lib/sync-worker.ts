import { configurationStep, fullIssue } from "./expanded-data.ts";
import { randomUUID } from "node:crypto";
import {workspaceSourceEnabled} from "./workspace-sources.ts";
import { accountConnection,accountPreferences } from "./accounts.ts";
import { JiraRequestError, jiraFetch, openClient } from "./jira.ts";
import { executeWorkspace, nextOffset, record, type JiraRead } from "./jira-workspace.ts";
import { SyncStore, syncScope, type ResourceState, type SyncState } from "./sync-store.ts";
import type { LiveSession } from "./types";

type Json = Record<string, unknown>;
const rows = (value: unknown) => Array.isArray(value) ? value.map(record) : [];
const numeric = (value: unknown) => typeof value === "number" ? value : null;
export async function syncStep(store: SyncStore, state: SyncState, get: JiraRead, product: "cloud" | "server") {
  const base = "/rest/api/" + (product === "cloud" ? "3" : "2");
  state.nextRun = Date.now();
  if (state.phase === "idle") {
    state.generation = randomUUID(); state.phase = "issues"; state.cursor = ""; state.seen = [];
    state.lastKey = ""; state.detailKey = ""; state.kind = "history"; state.issueCount = 0; state.detailCount = 0;
    state.startedAt = new Date().toISOString(); state.error = ""; state.categories = {};
    try { state.categories = Object.fromEntries(rows(await get(base + "/status")).map((status) => [String(status.name), String(record(status.statusCategory).key ?? "")])); } catch { /* Coverage remains explicit when status metadata is unavailable. */ }
  }
  if (state.phase === "issues") {
    let searchResponse: Json = {};
    let fieldDefinitions: Json[] | null = null;
    const result = await executeWorkspace({ action: "search", target: "", cursor: state.cursor, jql: "ORDER BY key ASC" }, async (path) => {
      const url = new URL(path, "https://jira.invalid");
      if (url.pathname.includes("/search")) url.searchParams.set("fields", "*all");
      const response = await get(url.pathname + url.search);
      if (path.includes("/search")) searchResponse = record(response);
      if (path.endsWith("/field")) fieldDefinitions = rows(response);
      return response;
    }, product);
    if (product === "cloud" && !result.next && searchResponse.isLast !== true) throw new Error("Jira did not confirm the last issue page.");
    if (!result.next && result.total !== null) {
      const keys = new Set([...store.all<import("./types").WorkItem>(state.scope, state.generation, "issue").map((issue) => issue.key), ...result.issues.map((issue) => issue.key)]);
      if (keys.size < result.total) throw new Error("The issue sweep ended before Jira's reported total.");
    }
    if (result.notices.some((notice) => notice.includes("repeated")) || (result.next && state.seen.includes(result.next))) throw new Error("Jira repeated its issue cursor. Sync stopped without publishing an incomplete dataset.");
    if (result.next && !result.issues.length) throw new Error("Jira returned an empty issue page with more pages indicated.");
    return () => {
      const rawIssues = rows(searchResponse.issues);
      store.put(state.scope, state.generation, "issue-page", state.cursor || "first", {
        cursor: state.cursor, next: result.next, startAt: numeric(searchResponse.startAt),
        total: result.total, returned: result.issues.length, keys: result.issues.map((issue) => issue.key),
        terminal: product === "cloud" ? searchResponse.isLast === true : result.next === null && result.total !== null,
        capturedAt: new Date().toISOString(),
        returnedFields: [...new Set(rawIssues.flatMap((issue) => Object.keys(record(issue.fields))))],
      });
      if (fieldDefinitions) store.put(state.scope, state.generation, "audit-metadata", "fields", fieldDefinitions.map((field) => ({ id: field.id, name: field.name, custom: field.custom, schema: field.schema })));
      for (const issue of result.issues) {
        const raw = rawIssues.find((entry) => entry.key === issue.key);
        const fields = record(raw?.fields);
        store.put(state.scope, state.generation, "issue", issue.key, fullIssue(issue, fields));
        store.put(state.scope, state.generation, "issue-fields", issue.key, { fields, fetchedAt: new Date().toISOString(), requestedAll: true });
      }
      state.issueCount = store.count(state.scope, state.generation, "issue");
      if (result.next) { state.seen.push(state.cursor); state.cursor = result.next; }
      else { state.phase = "details"; state.cursor = ""; state.seen = []; }
      state.attempts = 0;
    };
  }
  const issue = state.detailKey
    ? store.get<import("./types").WorkItem>(state.scope, state.generation, "issue", state.detailKey)
    : store.nextIssue(state.scope, state.generation, state.lastKey);
  if (!issue) return configurationStep(store, state, get, product);
  state.detailKey = issue.key;
  const kind = state.kind;
  const saved = store.get<ResourceState>(state.scope, state.generation, kind + "-state", issue.key);
  const cursor = saved?.cursor ?? "";
  const seen = saved?.seen ?? [];
  let raw: Json, entries: Json[], complete = false, next: string | null = null, error = "";
  try {
    if (kind === "history" && product === "server") {
      raw = record(record(await get(base + "/issue/" + issue.key + "?fields=summary&expand=changelog")).changelog);
      entries = rows(raw.histories);
      complete = numeric(raw.total) !== null && Number(raw.total) <= entries.length;
      if (!complete) error = "This Data Center instance exposes only expanded history; completeness could not be established.";
    } else {
      const resource = kind === "history" ? "changelog" : kind === "worklogs" ? "worklog" : "comment";
      raw = record(await get(base + "/issue/" + issue.key + "/" + resource + "?maxResults=100&startAt=" + (cursor || "0")));
      entries = rows(raw[kind === "history" ? "values" : kind]);
      next = nextOffset(raw, entries.length, Number(cursor || 0));
      if (next && (seen.includes(next) || next === cursor)) throw new Error("Repeated detail cursor.");
      const total = numeric(raw.total);
      const uniqueNew = [...new Set(entries.map((entry) => String(entry.id)))].filter((id) => !store.get(state.scope, state.generation, kind, issue.key + ":" + id)).length;
      const loaded = store.resourceCount(state.scope, state.generation, kind, issue.key) + uniqueNew;
      complete = !next && (raw.isLast === true || (total !== null && loaded >= total));
      if (!next && !complete) error = "Jira did not provide enough pagination metadata to establish completeness.";
    }
  } catch (cause) {
    if (!(cause instanceof JiraRequestError) || ![400, 403, 404].includes(cause.status)) throw cause;
    raw = {}; entries = []; error = cause.status === 403 ? "Permission denied." : "Resource unavailable on this Jira instance.";
  }
  const response = raw, batch = entries;
  return () => {
    batch.forEach((entry, index) => store.put(state.scope, state.generation, kind, issue.key + ":" + String(entry.id ?? (Number(cursor || 0) + index)), { issue: issue.key, entry }));
    store.put(state.scope, state.generation, kind + "-page", issue.key + ":" + (cursor || "first"), {
      issue: issue.key, cursor, next, returned: batch.length, total: numeric(response.total),
      startAt: numeric(response.startAt), ids: batch.map((entry) => entry.id ?? null),
      error, complete, capturedAt: new Date().toISOString(),
      expanded: kind === "history" && product === "server",
    });
    const progress: ResourceState = { complete, error, cursor: next ?? "", seen: [...seen, cursor], total: numeric(response.total) };
    store.put(state.scope, state.generation, kind + "-state", issue.key, progress);
    if (!next) {
      if (kind === "history") state.kind = "worklogs";
      else if (kind === "worklogs") state.kind = "comments";
      else { state.kind = "history"; state.lastKey = issue.key; state.detailKey = ""; state.detailCount++; }
    }
    state.attempts = 0; state.error = "";
  };
}
export async function runWorkerStep(store: SyncStore) {
  store.heartbeat();
  const claim = store.claim(); if (!claim) return false;
  const { state, lease } = claim;
  try {
    if(!workspaceSourceEnabled((await accountPreferences(state.owner)).workspaceSources,"jira")){state.nextRun=Date.now()+60000;store.checkpoint(state,lease);return true;}
    const connection = await accountConnection(state.owner);
    const auth: LiveSession | null = connection ? { mode: "live", ...connection } : null;
    if (!auth || syncScope(state.owner, auth) !== state.scope) {
      state.enabled = false; state.phase = "error"; state.error = "Connection changed or disconnected. Start sync for the current connection.";
      store.checkpoint(state, lease); return true;
    }
    const client = await openClient(auth);
    const apply = await syncStep(store, state, (path) => jiraFetch(auth.site, path, client.authorization), client.product);
    store.transaction(() => { apply(); store.checkpoint(state, lease); });
  } catch (cause) {
    const previous = store.state(state.scope) ?? state;
    previous.attempts++;
    previous.error = cause instanceof JiraRequestError ? cause.message : "Sync could not finish this step. Retry or restart the sync.";
    previous.nextRun = Date.now() + Math.max(cause instanceof JiraRequestError ? cause.retryAfterMs ?? 0 : 0, Math.min(15 * 60000, 30000 * 2 ** Math.min(previous.attempts, 5)));
    if (previous.attempts >= 5 || (cause instanceof JiraRequestError && [401, 403].includes(cause.status))) { previous.phase = "error"; previous.enabled = false; }
    store.checkpoint(previous, lease);
  }
  return true;
}
