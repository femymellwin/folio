import assert from "node:assert/strict";
import { describe, it } from "node:test";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { SyncStore, syncScope } from "./sync-store.ts";
import { syncStep } from "./sync-worker.ts";
import { JiraRequestError } from "./jira.ts";
import { writeOnce } from "./write-once.ts";

function source(count = 121) {
  return async (path: string): Promise<unknown> => {
    const url = new URL(path, "https://example.atlassian.net");
    if (url.pathname.endsWith("/status")) return [{ name: "Building", statusCategory: { key: "indeterminate" } }];
    if (url.pathname.endsWith("/field")) return [];
    if (url.pathname.endsWith("/search/jql")) {
      assert.equal(url.searchParams.get("jql"), "ORDER BY key ASC");
      const offset = Number(url.searchParams.get("nextPageToken") ?? 0);
      const end = Math.min(count, offset + 50);
      return { issues: Array.from({ length: end - offset }, (_, index) => ({
        key: "TEST-" + (offset + index + 1), fields: { summary: "Issue " + (offset + index + 1), project: { key: offset + index < 70 ? "A" : "B", name: "Project" }, status: { name: "Building", statusCategory: { key: "indeterminate" } }, created: "2026-12-01T10:00:00Z", duedate: "2026-12-10", timespent: 3600, assignee: { displayName: "Avery" } },
      })), isLast: end >= count, ...(end < count ? { nextPageToken: String(end) } : {}) };
    }
    const resource = url.pathname.split("/").at(-1)!;
    const total = url.pathname.includes("/TEST-1/") ? resource === "changelog" ? 201 : resource === "worklog" ? 205 : 120 : 0;
    const start = Number(url.searchParams.get("startAt") ?? 0);
    const entries = Array.from({ length: Math.min(100, Math.max(0, total - start)) }, (_, index) => ({ id: String(start + index), created: "2026-12-02T10:00:00Z", timeSpentSeconds: 60, items: [] }));
    return { [resource === "changelog" ? "values" : resource === "worklog" ? "worklogs" : "comments"]: entries, total, maxResults: 100 };
  };
}
async function oneStep(store: SyncStore, get: (path: string) => Promise<unknown>) {
  const claimed = store.claim(); assert.ok(claimed);
  const apply = await syncStep(store, claimed.state, get, "cloud");
  store.transaction(() => { apply(); store.checkpoint(claimed.state, claimed.lease); });
  return claimed.state;
}
async function finish(store: SyncStore, scope: string, get: (path: string) => Promise<unknown>) {
  let guard = 0;
  while (true) {
    assert.ok(++guard < 2000, "Sync must make forward progress.");
    const state = await oneStep(store, get);
    assert.equal(state.scope, scope);
    if (state.phase === "idle" && state.completedAt) return state;
  }
}

describe("durable full sync", () => {
  it("collects every page, aggregates over 50 issues, and pages all detail resources", async () => {
    const store = new SyncStore(":memory:");
    try {
      store.configure("one", "owner", true);
      const state = await finish(store, "one", source());
      assert.equal(state.issueCount, 121);
      assert.equal(state.detailCount, 121);
      assert.equal(store.report("one")?.count, 121);
      assert.equal(store.report("one")?.hours.logged, 121);
      assert.equal(store.report("one")?.history.complete, 121);
      assert.equal(store.entries("one", state.published, "history", "TEST-1").length, 201);
      assert.equal(store.entries("one", state.published, "worklogs", "TEST-1").length, 205);
      assert.equal(store.entries("one", state.published, "comments", "TEST-1").length, 120);
      assert.equal(store.report("one", "A")?.count, 70);
      assert.equal(store.issuePage("one", state.published, "", 1).length, 21);
      assert.equal(store.resourcePage("one", state.published, "history", "TEST-1", 0).length, 100);
      assert.equal(store.resourcePage("one", state.published, "history", "TEST-1", 2).length, 1);
      assert.equal(store.report("one")?.count, 121, "Display pagination must not change aggregate totals.");
      assert.equal(store.snapshots("one").length, 1);
      assert.equal(store.snapshots("one")[0].issues, 121);
    } finally { store.close(); }
  });

  it("resumes an interrupted sweep from persisted SQLite checkpoints", async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), "folio-sync-"));
    const file = path.join(directory, "test.sqlite");
    try {
      let store = new SyncStore(file);
      store.configure("resume", "owner", true);
      const state = await oneStep(store, source(51));
      assert.equal(state.cursor, "50");
      assert.equal(store.report("resume"), null, "Staging data must not be published.");
      store.close();
      store = new SyncStore(file);
      const next = await oneStep(store, source(51));
      assert.equal(next.issueCount, 51);
      await finish(store, "resume", source(51));
      assert.equal(store.report("resume")?.count, 51);
      store.close();
    } finally { fs.rmSync(directory, { recursive: true, force: true }); }
  });

  it("resumes in the middle of a multi-page history without losing or duplicating entries", async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), "folio-deep-resume-"));
    const file = path.join(directory, "test.sqlite");
    try {
      let store = new SyncStore(file);
      store.configure("resume", "owner", true);
      await oneStep(store, source(1));
      const state = await oneStep(store, source(1));
      assert.equal(store.get<{ cursor: string }>("resume", state.generation, "history-state", "TEST-1")?.cursor, "100");
      store.close();
      store = new SyncStore(file);
      const published = await finish(store, "resume", source(1));
      assert.equal(store.entries("resume", published.published, "history", "TEST-1").length, 201);
      assert.equal(store.report("resume")?.history.complete, 1);
      store.close();
    } finally { fs.rmSync(directory, { recursive: true, force: true }); }
  });

  it("keeps truncated Data Center history incomplete while collecting all worklogs", async () => {
    const store = new SyncStore(":memory:");
    try {
      store.configure("server", "owner", true);
      const cloud = source(1);
      const get = async (path: string): Promise<unknown> => {
        if (path.includes("expand=changelog")) return { changelog: { total: 250, histories: [{ id: "old", created: "2026-12-01", items: [] }] } };
        if (path.includes("/search?")) {
          const response = await cloud(path.replace("/search?", "/search/jql?")) as Record<string, unknown>;
          return { ...response, total: 1 };
        }
        return cloud(path);
      };
      let state;
      for (let step = 0; step < 30; step++) {
        const claimed = store.claim()!;
        const apply = await syncStep(store, claimed.state, get, "server");
        store.transaction(() => { apply(); store.checkpoint(claimed.state, claimed.lease); });
        state = claimed.state;
        if (state.phase === "idle" && state.completedAt) break;
      }
      assert.equal(state?.phase, "idle");
      assert.equal(store.report("server")?.history.complete, 0);
      assert.equal(store.report("server")?.history.worklogs, 1);
      assert.equal(store.entries("server", state!.published, "worklogs", "TEST-1").length, 205);
    } finally { store.close(); }
  });

  it("isolates account data and replaces removed issues only after publication", async () => {
    const store = new SyncStore(":memory:");
    try {
      store.configure("a", "alice", true);
      await finish(store, "a", source(2));
      assert.equal(store.report("b"), null);
      store.configure("a", "alice", true, true);
      const staged = await oneStep(store, source(0));
      assert.equal(staged.phase, "details");
      assert.equal(store.report("a")?.count, 2);
      await finish(store, "a", source(0));
      assert.equal(store.report("a")?.count, 0);
      assert.equal(store.snapshots("a").length, 2);
      const auth = { mode: "live" as const, site: "https://example.atlassian.net", email: "a@example.com", token: "test-token-one" };
      assert.notEqual(syncScope("alice", auth), syncScope("bob", auth));
      assert.notEqual(syncScope("alice", auth), syncScope("alice", { ...auth, token: "test-token-two" }));
    } finally { store.close(); }
  });

  it("leases jobs to one worker and prevents configuration races", () => {
    const store = new SyncStore(":memory:");
    try {
      store.configure("a", "alice", true);
      const first = store.claim()!;
      assert.ok(first);
      assert.equal(store.claim(), null);
      assert.throws(() => store.configure("a", "alice", false), /step is running/);
      store.checkpoint(first.state, first.lease);
      store.configure("a", "alice", false);
      assert.equal(store.claim(), null);
      store.configure("a", "alice", true);
      assert.ok(store.claim());
    } finally { store.close(); }
  });

  it("refuses repeated cursors and unknown completion instead of publishing partial data", async () => {
    const store = new SyncStore(":memory:");
    try {
      const state = store.configure("a", "alice", true);
      const get = async (path: string) => path.endsWith("/field") || path.endsWith("/status") ? [] : { issues: [], nextPageToken: "repeat" };
      await assert.rejects(() => syncStep(store, state, get, "cloud"), /empty issue page/);
      const unknown = async (path: string) => path.endsWith("/field") || path.endsWith("/status") ? [] : { issues: [] };
      await assert.rejects(() => syncStep(store, state, unknown, "cloud"), /last issue page/);
      assert.equal(store.report("a"), null);
    } finally { store.close(); }
  });

  it("records inaccessible detail resources without claiming complete coverage", async () => {
    const store = new SyncStore(":memory:");
    try {
      store.configure("a", "alice", true);
      const fixture = source(1);
      await finish(store, "a", async (path) => {
        if (path.includes("/TEST-1/")) throw new JiraRequestError(403, "Forbidden");
        return fixture(path);
      });
      const report = store.report("a")!;
      assert.equal(report.count, 1);
      assert.equal(report.history.complete, 0);
      assert.equal(report.history.worklogs, 0);
      assert.equal(report.history.comments, 0);
      assert.equal(report.cycleDays, null);
    } finally { store.close(); }
  });

  it("rolls back publication and snapshots together when a transaction fails", async () => {
    const store = new SyncStore(":memory:");
    try {
      const state = store.configure("a", "alice", true);
      state.generation = "generation";
      assert.throws(() => store.transaction(() => { store.publish(state); throw new Error("Simulated crash"); }));
      assert.equal(store.snapshots("a").length, 0);
      assert.equal(store.report("a"), null);
    } finally { store.close(); }
  });
});

describe("legacy local action receipts", () => {
  it("deduplicates repeated submissions and rejects payload changes", async () => {
    const store = new SyncStore(":memory:");
    try {
      let calls = 0;
      const action = async () => { calls++; return { key: "A-1" }; };
      const first = await writeOnce(store, "scope", "id", "payload", action);
      assert.deepEqual(await writeOnce(store, "scope", "id", "payload", action), first);
      assert.equal(calls, 1);
      await assert.rejects(() => writeOnce(store, "scope", "id", "different", action), /different action/);
      await assert.rejects(() => writeOnce(store, "scope", "unknown", "payload", async () => { throw new JiraRequestError(0, "Unknown outcome"); }), /Unknown outcome/);
      await assert.rejects(() => writeOnce(store, "scope", "unknown", "payload", action), /outcome is unknown/);
      assert.equal(calls, 1);
    } finally { store.close(); }
  });

  it("blocks concurrent requests with the same ID while the first action is pending", async () => {
    const store = new SyncStore(":memory:");
    try {
      let release!: () => void;
      const first = writeOnce(store, "scope", "id", "payload", () => new Promise<void>((resolve) => { release = resolve; }));
      await assert.rejects(() => writeOnce(store, "scope", "id", "payload", async () => ({})), /pending/);
      release(); await first;
    } finally { store.close(); }
  });
});
