import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { auditLocal, compareKeys, verifyIssuePages, type PageReceipt } from "./sync-audit.ts";
import { SyncStore } from "./sync-store.ts";
import { sampleDashboard } from "./sample.ts";
function page(overrides: Partial<PageReceipt>): PageReceipt {
  return { cursor: "", next: null, returned: 1, keys: ["A-1"], terminal: true, total: 1, capturedAt: "2026-12-21", startAt: 0, ...overrides };
}
describe("live audit evidence", () => {
  it("verifies a connected complete page chain against stored identities", () => {
    const result = verifyIssuePages([
      page({ returned: 2, keys: ["A-1", "A-2"], total: 3, next: "2", terminal: false }),
      page({ cursor: "2", keys: ["A-3"], total: 3, startAt: 2 }),
    ], ["A-3", "A-1", "A-2"]);
    assert.equal(result.verified, true);
    assert.equal(result.uniqueIssues, 3);
  });
  it("rejects gaps, wrong offsets, and disconnected pages", () => {
    assert.equal(verifyIssuePages([page({ next: "50", terminal: false })], ["A-1"]).verified, false);
    assert.equal(verifyIssuePages([page({ startAt: 5 })], ["A-1"]).verified, false);
    assert.equal(verifyIssuePages([page({}), page({ cursor: "50", startAt: 50 })], ["A-1"]).verified, false);
  });
  it("rejects repeated identities, false totals, and unproven terminal pages", () => {
    assert.equal(verifyIssuePages([page({ keys: ["A-1", "A-1"], returned: 2 })], ["A-1"]).verified, false);
    assert.equal(verifyIssuePages([page({ total: 2 })], ["A-1"]).verified, false);
    assert.equal(verifyIssuePages([page({ terminal: false })], ["A-1"]).verified, false);
  });
  it("compares identities rather than accepting equal counts", () => {
    const result = compareKeys(["A-1", "A-2"], ["A-1", "A-3"]);
    assert.equal(result.synced, result.live);
    assert.equal(result.sameKeys, false);
    assert.deepEqual(result.liveOnly, ["A-3"]);
    assert.deepEqual(result.syncedOnly, ["A-2"]);
  });
  it("detects incomplete detail counts even when a coverage flag says complete", () => {
    const store = new SyncStore(":memory:");
    try {
      const state = store.configure("audit", "owner", true);
      state.generation = "generation";
      const issue = { ...sampleDashboard().issues[0], key: "A-1" };
      store.put("audit", "generation", "issue", issue.key, issue);
      store.put("audit", "generation", "issue-page", "first", page({}));
      for (const kind of ["history", "comments", "worklogs"]) {
        store.put("audit", "generation", kind, "A-1:1", { issue: "A-1", entry: { id: "1", created: "2026-12-01", items: [] } });
        store.put("audit", "generation", kind + "-state", "A-1", { complete: true, error: "", cursor: "", seen: [""], total: 2 });
        store.put("audit", "generation", kind + "-page", "A-1:first", { issue: "A-1", cursor: "", next: null, startAt: 0, returned: 1, ids: ["1"], total: 2, complete: true, error: "", expanded: false });
      }
      const claim = store.claim()!;
      store.transaction(() => { store.publish(state); store.checkpoint(state, claim.lease); });
      const result = auditLocal(store, "audit");
      assert.equal(result.pagination.verified, true);
      for (const resource of result.resources) {
        assert.equal(resource.completeIssues, 0);
        assert.match(resource.gaps[0].reason, /reported total/);
      }
    } finally { store.close(); }
  });
});
