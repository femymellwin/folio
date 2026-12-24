import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { AdoError, adoTransport, fetchItems, hierarchyItems, itemHistory, myItems, orgTags, verifyToken, type AdoTransport } from "./ado.ts";
import { sprintHealth } from "./sprint-health.ts";
import { buildHierarchy } from "./hierarchy.ts";
import type { WorkItem } from "./types";

const raw = (id: number, fields: Record<string, unknown>) => ({ id, fields: { "System.TeamProject": "Orbit", "System.State": "New", "System.WorkItemType": "User Story", "System.Title": "Item " + id, "System.CreatedDate": "2026-12-01T00:00:00Z", "System.ChangedDate": "2026-12-20T00:00:00Z", ...fields } });
const TYPES = { value: [{ name: "User Story", states: [{ name: "New", category: "Proposed" }, { name: "Active", category: "InProgress" }, { name: "Closed", category: "Completed" }] }, { name: "Epic", states: [{ name: "New", category: "Proposed" }] }, { name: "Feature", states: [{ name: "New", category: "Proposed" }] }, { name: "Task", states: [{ name: "Active", category: "InProgress" }] }] };

function fake(routes: Record<string, (body?: unknown) => unknown>): AdoTransport & { calls: string[] } {
  const calls: string[] = [];
  const transport = (async (url: string, init?: { body?: unknown }) => {
    calls.push(url);
    const match = Object.keys(routes).find((pattern) => url.includes(pattern));
    if (!match) throw new AdoError(404, "no route " + url);
    return routes[match](init?.body);
  }) as AdoTransport & { calls: string[] };
  transport.calls = calls;
  return transport;
}

describe("azure devops client", () => {
  it("gives every organization a short unique key prefix", () => {
    const tags = orgTags(["Example-Team", "Example-Security", "Example-Platform", "Example-Group", "aurora", "Example-Experience"]);
    assert.equal(tags.get("Example-Team"), "ET");
    assert.equal(tags.get("aurora"), "AUR");
    assert.equal(new Set(tags.values()).size, 6, "unique even when initials collide");
    for (const tag of tags.values()) assert.match(tag + "-1", /^[A-Z][A-Z0-9_]{0,30}-\d+$/);
  });

  it("lists organizations from the token's profile", async () => {
    const get = fake({ "profiles/me": () => ({ id: "u1", displayName: "Jordan" }), "_apis/accounts": () => ({ value: [{ accountName: "Example-Team" }, { accountName: "aurora" }] }) });
    assert.deepEqual(await verifyToken(get), { user: "Jordan", orgs: ["aurora", "Example-Team"] });
  });

  it("maps fields, state categories, hours and parents", async () => {
    const get = fake({
      workitemsbatch: (body) => { assert.deepEqual((body as { ids: number[] }).ids, [7, 8]); return { value: [raw(7, { "System.State": "Active", "System.AssignedTo": { displayName: "Ana" }, "System.Tags": "api; Blocked", "Microsoft.VSTS.Common.Priority": 1, "Microsoft.VSTS.Scheduling.StoryPoints": 5, "System.Parent": 3, "System.BoardColumn": "Doing", "System.Description": "<p>Hello&nbsp;<b>world</b></p>" }), raw(8, { "System.WorkItemType": "Task", "System.State": "Active", "Microsoft.VSTS.Scheduling.RemainingWork": 4, "Microsoft.VSTS.Scheduling.CompletedWork": 2.5 })] }; },
      workitemtypes: () => TYPES,
    });
    const [story, task] = await fetchItems(get, "Example-Team", "ET", [7, 8, 7, -1]);
    assert.equal(story.key, "ET-7");
    assert.equal(story.statusCategory, "indeterminate");
    assert.equal(story.priority, "Highest");
    assert.equal(story.parentKey, "ET-3");
    assert.equal(story.statusId, "Doing");
    assert.deepEqual(story.labels, ["api", "Blocked"]);
    assert.equal(story.description, "Hello world");
    assert.equal(story.source, "ado");
    assert.equal(story.ado?.url, "https://dev.azure.com/Example-Team/Orbit/_workitems/edit/7");
    assert.equal(task.remainingSeconds, 4 * 3600);
    assert.equal(task.spentSeconds, 2.5 * 3600);
  });

  it("queries my items at organization level", async () => {
    const get = fake({ "_apis/wit/wiql": (body) => { assert.match((body as { query: string }).query, /@Me/); return { workItems: [{ id: 1 }] }; }, workitemsbatch: () => ({ value: [raw(1, {})] }), workitemtypes: () => TYPES });
    const items = await myItems(get, "aurora", "AUR");
    assert.equal(items[0].key, "AUR-1");
    assert.ok(!get.calls[0].includes("/Orbit/"), "no project in the WIQL path");
  });

  it("loads missing ancestors so the hierarchy is complete", async () => {
    const get = fake({
      "_apis/wit/wiql": () => ({ workItems: [{ id: 10 }] }),
      workitemsbatch: (body) => {
        const ids = (body as { ids: number[] }).ids;
        if (ids[0] === 10) return { value: [raw(10, { "System.WorkItemType": "Task", "System.State": "Active", "System.Parent": 20 })] };
        if (ids[0] === 20) return { value: [raw(20, { "System.Parent": 30 })] };
        if (ids[0] === 30) return { value: [raw(30, { "System.WorkItemType": "Feature", "System.Parent": 40 })] };
        return { value: [null] };
      },
      workitemtypes: () => TYPES,
    });
    const { items } = await hierarchyItems(get, "Org1", "O", "Orbit", "", false);
    assert.deepEqual(items.map((item) => item.key).sort(), ["O-10", "O-20", "O-30"]);
    const roots = buildHierarchy(items);
    assert.equal(roots[0].level, "Feature");
    assert.equal(roots[0].children[0].children[0].item.key, "O-10");
  });

  it("turns updates into a readable history", async () => {
    const get = fake({ "/updates": () => ({ value: [
      { id: 1, revisedBy: { displayName: "Ana" }, fields: { "System.ChangedDate": { newValue: "2026-12-01T10:00:00Z" }, "System.State": { newValue: "New" }, "System.Rev": { newValue: 1 } } },
      { id: 2, revisedBy: { displayName: "Bo" }, fields: { "System.ChangedDate": { newValue: "2026-12-02T10:00:00Z" }, "System.AssignedTo": { oldValue: { displayName: "Ana" }, newValue: { displayName: "Bo" } } } },
      { id: 3, revisedBy: { displayName: "Bo" }, fields: { "System.Rev": { newValue: 3 } } },
    ] }) });
    const rows = await itemHistory(get, "Org1", "Orbit", 5);
    assert.equal(rows.length, 2, "noise-only updates are dropped");
    assert.equal(rows[0].cells["status (1)"], "Empty → New");
    assert.equal(rows[1].cells["assignee (1)"], "Ana → Bo");
    await assert.rejects(() => itemHistory(get, "Org1", "Orbit", -2), /valid work item/);
  });

  it("refuses bad organization names and foreign hosts", async () => {
    await assert.rejects(() => fetchItems(fake({}), "../evil", "E", [1]), /not valid/);
    await assert.rejects(() => adoTransport("x")("https://evil.example.com/_apis"), /unexpected host/);
  });
});

describe("sprint health", () => {
  const item = (key: string, patch: Partial<WorkItem>): WorkItem => ({ id: key, key, summary: key, status: "New", statusCategory: "new", priority: "Medium", type: "User Story", projectKey: "P", projectName: "P", assignee: "Ana", reporter: null, labels: [], created: "2026-11-25T00:00:00Z", updated: "2026-12-10T00:00:00Z", due: null, resolved: null, inSprint: true, parentKey: null, description: "", components: [], versions: [], resolution: null, ...patch });
  it("compares time elapsed with work done and flags sprint risks", () => {
    const health = sprintHealth({
      start: "2026-12-07T00:00:00Z", finish: "2026-12-18T00:00:00Z", workingDays: ["monday", "tuesday", "wednesday", "thursday", "friday"], teamDaysOff: [],
      capacity: [{ name: "Ana", perDay: 6, daysOff: 0 }, { name: "Bo", perDay: 6, daysOff: 0 }],
      previousOpen: [item("P-1", {})],
      items: [
        item("P-2", { storyPoints: 5, statusCategory: "done", status: "Closed" }),
        item("P-3", { storyPoints: 5 }),
        item("P-4", { storyPoints: null, created: "2026-12-09T00:00:00Z", assignee: null }),
        item("P-5", { type: "Task", statusCategory: "indeterminate", remainingSeconds: 40 * 3600, updated: "2026-12-01T00:00:00Z" }),
      ],
    }, new Date("2026-12-14T12:00:00Z"));
    assert.equal(health.days, 10);
    assert.equal(health.elapsed, 5);
    assert.equal(health.timePct, 50);
    assert.equal(health.workPct, 50);
    assert.equal(health.verdict.label, "On track");
    const ids = health.signals.map((signal) => signal.id);
    for (const id of ["added", "carry", "unassigned", "no-estimate", "stuck", "not-started"]) assert.ok(ids.includes(id), id);
    const ana = health.load.find((row) => row.name === "Ana")!;
    assert.equal(ana.capacityLeft, 30);
    assert.equal(ana.overloaded, true, "40h of tasks vs 30h capacity left");
  });
});
