import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fullIssue, configurationStep, readCollection, type ConfigurationCapture } from "./expanded-data.ts";
import { sampleDashboard } from "./sample.ts";
import { SyncStore } from "./sync-store.ts";
import { syncStep } from "./sync-worker.ts";
import { attachmentDisposition, safeAttachmentUrl } from "./attachments.ts";
import { displayFieldValue, hasFieldValue } from "./field-values.ts";
import { JiraRequestError } from "./jira.ts";

describe("expanded Jira fields and configuration", () => {
  it("preserves descriptions longer than preview and detail limits", () => {
    const description = "Full description. ".repeat(2000);
    const result = fullIssue(sampleDashboard().issues[0], { description });
    assert.equal(result.description, description.trim());
    assert.equal(result.descriptionComplete, true);
    assert.equal(fullIssue(sampleDashboard().issues[0], {}).descriptionComplete, false);
    const adf = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: description }] }] };
    assert.equal(fullIssue(sampleDashboard().issues[0], { description: adf }).description, description.trim());
  });
  it("requests all fields and persists original custom values and attachment metadata", async () => {
    const store = new SyncStore(":memory:");
    try {
      const state = store.configure("expanded", "owner", true);
      const raw = { description: "long ".repeat(1000), customfield_10000: { value: "Customer impact" }, customfield_20000: null, attachment: [{ id: "1", filename: "file.txt", size: 4 }] };
      const apply = await syncStep(store, state, async (path) => {
        if (path.endsWith("/status") || path.endsWith("/field")) return [];
        const url = new URL(path, "https://jira.example.com");
        assert.equal(url.searchParams.get("fields"), "*all");
        return { issues: [{ key: "A-1", fields: raw }], isLast: true };
      }, "cloud");
      apply();
      assert.deepEqual(store.get<{ fields: unknown }>("expanded", state.generation, "issue-fields", "A-1")?.fields, raw);
      assert.equal(store.get<{ description: string }>("expanded", state.generation, "issue", "A-1")?.description, raw.description.trim());
    } finally { store.close(); }
  });
  it("collects complete configuration pages and rejects ambiguous pagination", async () => {
    const calls: string[] = [];
    const records = await readCollection(async (path) => {
      calls.push(path);
      return path.includes("startAt=0") ? { values: [{ id: "1" }], startAt: 0, total: 2 } : { values: [{ id: "2" }], startAt: 1, total: 2 };
    }, "/rest/agile/1.0/board");
    assert.equal(records.length, 2);
    assert.equal(calls.length, 2);
    await assert.rejects(() => readCollection(async () => ({ values: [], total: 1 }), "/board"), /completion metadata/);
    await assert.rejects(() => readCollection(async () => ({ values: [{ id: "1" }], startAt: 5, total: 1 }), "/board"), /unexpected offset/);
  });
  it("stores richer project/release/board configuration and explicit access failures", async () => {
    const store = new SyncStore(":memory:");
    try {
      const state = store.configure("config", "owner", true);
      state.generation = "generation"; state.phase = "details"; state.startedAt = new Date().toISOString();
      const get = async (path: string): Promise<unknown> => {
        const url = new URL(path, "https://jira.example.com");
        if (url.pathname === "/rest/api/2/project") return [{ key: "A", name: "Project A" }];
        if (url.pathname === "/rest/agile/1.0/board") return { values: [{ id: 1, name: "Delivery", type: "scrum" }], isLast: true };
        if (url.pathname.endsWith("/project/A")) return { key: "A", description: "Full project description", lead: { displayName: "Avery" }, issueTypes: [{ id: "1", name: "Story" }] };
        if (url.pathname.endsWith("/versions")) return [{ id: "4", name: "Release 1", releaseDate: "2026-12-22", released: false }];
        if (url.pathname.endsWith("/components")) return [{ name: "Checkout", lead: { displayName: "Avery" } }];
        if (url.pathname.endsWith("/configuration")) return { columnConfig: { columns: [{ name: "Doing" }] }, estimation: { type: "field" }, filter: { id: "99" } };
        if (url.pathname.endsWith("/filter/99")) return { name: "Delivery filter", jql: "project = A" };
        if (url.pathname.endsWith("/quickfilter")) throw new JiraRequestError(403, "Forbidden");
        if (url.pathname.endsWith("/sprint")) return { values: [{ name: "Sprint", goal: "Ship checkout" }], isLast: true };
        return { id: "1", name: "Delivery", type: "scrum" };
      };
      for (let index = 0; index < 20 && state.published !== state.generation; index++) (await configurationStep(store, state, get, "server"))();
      assert.equal(state.published, "generation");
      const project = store.get<ConfigurationCapture>("config", "generation", "project-detail", "A");
      assert.equal((project?.data as { description: string }).description, "Full project description");
      assert.equal(store.get<ConfigurationCapture>("config", "generation", "board-quickfilters", "1")?.status, 403);
      assert.equal(store.get<ConfigurationCapture>("config", "generation", "board-filter", "1")?.available, true);
      assert.equal(store.get<ConfigurationCapture>("config", "generation", "project-releases", "A")?.available, true);
    } finally { store.close(); }
  });
  it("formats populated custom values without hiding false or zero", () => {
    assert.equal(hasFieldValue(false), true);
    assert.equal(hasFieldValue(0), true);
    assert.equal(hasFieldValue([]), false);
    assert.equal(hasFieldValue(null), false);
    assert.equal(hasFieldValue({ type: "doc", content: [] }), false);
    assert.equal(displayFieldValue([{ value: "Customer" }, { displayName: "Avery" }]), "Customer, Avery");
    assert.equal(displayFieldValue({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Rich text" }] }] }).trim(), "Rich text");
  });
});
describe("attachment download boundaries", () => {
  it("allows same-site downloads and rejects credential forwarding and insecure locations", () => {
    assert.equal(safeAttachmentUrl("https://jira.example.com", "/secure/attachment/1/file").origin, "https://jira.example.com");
    assert.throws(() => safeAttachmentUrl("https://jira.example.com", "https://other.example.com/file"));
    assert.throws(() => safeAttachmentUrl("https://jira.example.com", "http://jira.example.com/file"));
    assert.throws(() => safeAttachmentUrl("https://jira.example.com", "https://user:pass@jira.example.com/file"));
    assert.throws(() => safeAttachmentUrl("https://jira.example.com", "//evil.example.com/file"));
  });
  it("generates safe forced-download filenames including Unicode", () => {
    const header = attachmentDisposition('Report\r\nX-Test: bad/"/résumé.pdf');
    assert.equal(header.includes("\r"), false);
    assert.equal(header.includes("\n"), false);
    assert.ok(header.startsWith("attachment;"));
    assert.ok(header.includes("filename*=UTF-8''"));
    assert.ok(header.includes("%C3%A9"));
  });
});
