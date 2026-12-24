import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ageBuckets, detectAnomalies, issueFlags, peopleLoad } from "./anomalies.ts";
import { buildHierarchy, flatten } from "./hierarchy.ts";
import type { WorkItem } from "./types";

const now = new Date("2026-06-15T12:00:00Z");
const day = (offset: number) => new Date(now.getTime() + offset * 86_400_000).toISOString();
const item = (patch: Partial<WorkItem>): WorkItem => ({
  id: patch.key ?? "X-1", key: "X-1", summary: "Item", status: "To Do", statusCategory: "new", priority: "Medium", type: "Story",
  projectKey: "X", projectName: "X", assignee: "Ana", reporter: "Ana", labels: [], created: day(-1), updated: day(-1), due: null,
  resolved: null, inSprint: false, parentKey: null, description: "", components: [], versions: [], resolution: null, ...patch,
});

describe("anomalies", () => {
  it("detects the main rules and sorts high severity first", () => {
    const found = detectAnomalies([
      item({ key: "X-1", due: day(-3).slice(0, 10) }),
      item({ key: "X-2", status: "Blocked", statusCategory: "indeterminate" }),
      item({ key: "X-3", statusCategory: "indeterminate", status: "In Progress", updated: day(-20), assignee: null }),
      item({ key: "X-4", priority: "Highest", created: day(-10) }),
      item({ key: "X-5", statusCategory: "done", status: "Done", resolution: null }),
      item({ key: "X-6", estimateSeconds: 3600, spentSeconds: 7200 }),
      item({ key: "X-7", updated: day(-90) }),
    ], now);
    const ids = found.map((anomaly) => anomaly.id);
    for (const id of ["overdue", "blocked", "stalled", "ghost", "urgent-idle", "done-unresolved", "over-budget", "forgotten"]) assert.ok(ids.includes(id), id);
    assert.equal(found[0].severity, "high");
    assert.deepEqual(issueFlags(item({ key: "X-9" }), now), []);
  });

  it("does not flag missing estimates when the source has no estimate fields", () => {
    const found = detectAnomalies([item({ inSprint: true })], now);
    assert.ok(!found.some((anomaly) => anomaly.id === "no-estimate"));
    const withFields = detectAnomalies([item({ inSprint: true, storyPoints: null }), item({ key: "X-2", storyPoints: 3 })], now);
    assert.ok(withFields.some((anomaly) => anomaly.id === "no-estimate"));
  });

  it("flags overloaded people only against a real team average", () => {
    const issues = [
      ...Array.from({ length: 8 }, (_, i) => item({ key: "A-" + i, assignee: "Ana" })),
      item({ key: "B-1", assignee: "Bo" }), item({ key: "C-1", assignee: "Cy" }), item({ key: "D-1", assignee: "Di" }),
    ];
    const load = peopleLoad(issues, now);
    assert.equal(load[0].name, "Ana");
    assert.equal(load[0].overloaded, true);
    assert.equal(load.find((row) => row.name === "Bo")?.overloaded, false);
  });

  it("buckets open issues by age", () => {
    const buckets = ageBuckets([item({ created: day(-2) }), item({ key: "X-2", created: day(-40) }), item({ key: "X-3", created: day(-200), statusCategory: "done" })], now);
    assert.deepEqual(buckets.map((bucket) => bucket.count), [1, 0, 1, 0]);
  });
});

describe("hierarchy", () => {
  it("builds a multi-level tree with rollups and flags", () => {
    const roots = buildHierarchy([
      item({ key: "I-1", type: "Initiative" }),
      item({ key: "E-1", type: "Epic", parentKey: "I-1", statusCategory: "done", status: "Done", resolution: "Done" }),
      item({ key: "S-1", parentKey: "E-1" }),
      item({ key: "S-2", parentKey: "E-1", statusCategory: "done", status: "Done", resolution: "Done" }),
      item({ key: "T-1", type: "Sub-task", parentKey: "S-1", statusCategory: "indeterminate" }),
      item({ key: "E-2", type: "Epic", parentKey: "I-1" }),
      item({ key: "LOOSE-1" }),
    ], now);
    assert.equal(roots[0].item.key, "I-1");
    assert.equal(roots[0].level, "Initiative");
    const epic = roots[0].children.find((child) => child.item.key === "E-1")!;
    assert.equal(epic.rollup.total, 2);
    assert.equal(epic.rollup.pct, 50);
    assert.ok(epic.flags.some((flag) => flag.id === "closed-parent"));
    assert.ok(roots[0].children.find((child) => child.item.key === "E-2")!.flags.some((flag) => flag.id === "empty"));
    assert.equal(flatten(roots).length, 7);
  });

  it("survives parent cycles", () => {
    const roots = buildHierarchy([item({ key: "A-1", parentKey: "A-2" }), item({ key: "A-2", parentKey: "A-1" })], now);
    assert.equal(flatten(roots).length, 2);
  });
});
