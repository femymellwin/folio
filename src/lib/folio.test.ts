import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { loginAccount, passwordMatches, registerAccount, hashPassword } from "./accounts.ts";
import { matchesQuickFilter, sortIssues, ATTENTION_THRESHOLD, daysFromToday, rankAttention, summarize } from "./insights.ts";
import { mapDetail, mapIssue, normalizeSite, parseCredentials, plainText, tlsErrorCode, toCertificatePem } from "./jira.ts";
import { sampleDashboard, sampleDetail } from "./sample.ts";
import type { WorkItem } from "./types.ts";

const now = new Date(2026, 11, 21, 15, 0, 0);

function item(overrides: Partial<WorkItem> & Pick<WorkItem, "key" | "summary">): WorkItem {
  return {
    id: overrides.key,
    status: "To Do",
    statusCategory: "new",
    priority: "Medium",
    type: "Story",
    projectKey: "ATLAS",
    projectName: "Atlas",
    assignee: "Avery Chen",
    reporter: "Avery Chen",
    labels: [],
    created: "2026-12-01T09:00:00.000Z",
    updated: "2026-12-20T09:00:00.000Z",
    due: null,
    resolved: null,
    inSprint: false,
    parentKey: null,
    description: "",
    components: [],
    versions: [],
    resolution: null,
    ...overrides,
  };
}

describe("dates", () => {
  it("counts calendar days from today", () => {
    assert.equal(daysFromToday("2026-12-21", now), 0);
    assert.equal(daysFromToday("2026-12-18", now), -3);
    assert.equal(daysFromToday("2026-12-22", now), 1);
  });
});

describe("attention", () => {
  it("ranks overdue highest-priority work above a fresh low-priority issue", () => {
    const ranked = rankAttention(
      [
        item({ key: "LOW-1", summary: "Polish", priority: "Low", updated: now.toISOString() }),
        item({
          key: "HOT-1",
          summary: "Outage",
          priority: "Highest",
          status: "In Progress",
          statusCategory: "indeterminate",
          due: "2026-12-18",
          updated: "2026-12-19T09:00:00.000Z",
        }),
      ],
      now,
    );
    assert.equal(ranked[0]?.item.key, "HOT-1");
    assert.ok(ranked[0].score >= ATTENTION_THRESHOLD);
    assert.ok(ranked[0].reasons.some((reason) => reason.startsWith("Overdue")));
    assert.ok(ranked[1].score < ATTENTION_THRESHOLD);
  });

  it("drops finished work and names a blocked status", () => {
    const ranked = rankAttention(
      [
        item({ key: "DONE-1", summary: "Shipped", status: "Done", statusCategory: "done", priority: "Highest" }),
        item({ key: "BLK-1", summary: "Waiting", status: "Blocked", statusCategory: "indeterminate", priority: "Low" }),
      ],
      now,
    );
    assert.deepEqual(
      ranked.map((row) => row.item.key),
      ["BLK-1"],
    );
    assert.ok(ranked[0].reasons.includes("Status is Blocked"));
  });
});

describe("sample workspace", () => {
  it("surfaces overdue, started, and shipped work together", () => {
    const data = sampleDashboard(now);
    const stats = summarize(data.issues, data.shipped, now);
    assert.equal(stats.open, 14);
    assert.equal(stats.overdue, 3);
    assert.equal(stats.started, 6);
    assert.equal(stats.shipped, 5);
    assert.ok(stats.attention >= 3);
    assert.match(stats.narrative, /overdue/);
    assert.equal(stats.ranked[0]?.item.key, "LUMEN-88");
  });
});

describe("jira parsing", () => {
  it("accepts a cloud site and rejects local hosts", () => {
    assert.equal(normalizeSite("acme.atlassian.net"), "https://acme.atlassian.net");
    assert.equal(normalizeSite("https://jira.example.com/browse/X"), "https://jira.example.com");
    assert.throws(() => normalizeSite("http://acme.atlassian.net"), /https/);
    assert.throws(() => normalizeSite("http://localhost:8080"), /https|cannot be used/);
    assert.throws(() => normalizeSite("https://127.0.0.1"), /cannot be used/);
    assert.throws(() => normalizeSite("https://10.0.0.8"), /cannot be used/);
  });

  it("maps a search result into a work item", () => {
    const mapped = mapIssue(
      {
        id: "10001",
        key: "OPS-12",
        fields: {
          summary: "  Patch the image  ",
          status: { name: "To Do", statusCategory: { key: "new" } },
          priority: { name: "High" },
          issuetype: { name: "Bug" },
          project: { key: "OPS", name: "Ops" },
          assignee: { displayName: "Avery Chen" },
          reporter: { displayName: "Avery Chen" },
          labels: ["security"],
          created: "2026-12-16T09:00:00.000Z",
          updated: "2026-12-18T09:00:00.000Z",
          duedate: "2026-12-22",
          parent: { key: "OPS-1" },
        },
      },
      new Set(["OPS-12"]),
    );
    assert.equal(mapped.summary, "Patch the image");
    assert.equal(mapped.statusCategory, "new");
    assert.equal(mapped.inSprint, true);
    assert.equal(mapped.parentKey, "OPS-1");
    assert.equal(mapped.due, "2026-12-22");
    assert.equal(mapped.description, "");
  });

  it("reads a description, a link, and a comment out of a Jira issue", () => {
    assert.equal(plainText("h2. Access\n\nPlease grant [GitHub|https://github.com] to [~vahan]."), "Access\n\nPlease grant GitHub to @vahan.");
    assert.equal(
      plainText({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Need the logs." }] }] }),
      "Need the logs.",
    );
    const detail = mapDetail(
      {
        key: "MLOPS-1055",
        fields: {
          summary: "access to github",
          description: "could you please give me access to GitHub",
          status: { name: "To Do", statusCategory: { key: "new" } },
          priority: { name: "Blocker" },
          issuetype: { name: "Story" },
          project: { key: "MLOPS", name: "ML-DevOps" },
          assignee: null,
          components: [{ name: "Access" }],
          issuelinks: [{ type: { outward: "blocks" }, outwardIssue: { key: "MLOPS-1", fields: { summary: "Onboarding", status: { name: "To Do" } } } }],
        },
      },
      { total: 2, comments: [{ id: "9", author: { displayName: "Vahan" }, created: "2026-01-12T08:30:00.000Z", body: "Still waiting." }] },
    );
    assert.equal(detail.description, "could you please give me access to GitHub");
    assert.equal(detail.assignee, null);
    assert.deepEqual(detail.components, ["Access"]);
    assert.equal(detail.links[0]?.key, "MLOPS-1");
    assert.equal(detail.links[0]?.relation, "blocks");
    assert.equal(detail.commentTotal, 2);
    assert.equal(detail.comments[0]?.author, "Vahan");
    const sample = sampleDetail("LUMEN-88", now);
    assert.equal(sample?.attachments[0]?.name, "privacy-label.pdf");
    assert.equal(sample?.comments.length, 1);
  });

  it("turns a DER certificate into PEM and reads a nested TLS error", () => {
    const pem = toCertificatePem(Buffer.from("hello"));
    assert.match(pem, /BEGIN CERTIFICATE/);
    assert.match(pem, /aGVsbG8=/);
    assert.equal(tlsErrorCode({ cause: { code: "UNABLE_TO_VERIFY_LEAF_SIGNATURE" } }), "UNABLE_TO_VERIFY_LEAF_SIGNATURE");
  });

  it("rejects a short token before calling Jira", () => {
    assert.throws(
      () => parseCredentials({ site: "acme.atlassian.net", email: "a@b.co", token: "short" }),
      /token/i,
    );
  });
});

describe("accounts", () => {
  it("checks a password and keeps each login on its own session", async () => {
    const hashed = hashPassword("correct-horse");
    assert.equal(passwordMatches("correct-horse", hashed.passwordSalt, hashed.passwordHash), true);
    assert.equal(passwordMatches("wrong-horse", hashed.passwordSalt, hashed.passwordHash), false);

    process.env.FOLIO_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "folio-"));
    const created = await registerAccount({ name: "Jordan Avery", email: "Jordan@Example.com", password: "correct-horse" });
    assert.equal(created.account.email, "jordan@example.com");
    assert.equal(created.jira, null);
    await assert.rejects(() => registerAccount({ name: "Other", email: "jordan@example.com", password: "correct-horse" }), /already exists/);
    const signedIn = await loginAccount({ email: "jordan@example.com", password: "correct-horse" });
    assert.notEqual(signedIn.sessionId, created.sessionId);
    await assert.rejects(() => loginAccount({ email: "jordan@example.com", password: "nope-nope" }), /do not match/);
  });
});

describe("workspace filters and sorting", () => {
  it("keeps completed and due-today issues out of overdue results", () => {
    assert.equal(matchesQuickFilter(item({ key: "A-1", summary: "Late", due: "2026-12-20" }), "overdue", now), true);
    assert.equal(matchesQuickFilter(item({ key: "A-2", summary: "Today", due: "2026-12-21" }), "overdue", now), false);
    assert.equal(matchesQuickFilter(item({ key: "A-3", summary: "Done", due: "2026-12-20", statusCategory: "done" }), "overdue", now), false);
    assert.equal(matchesQuickFilter(item({ key: "A-4", summary: "No due date" }), "overdue", now), false);
  });

  it("matches priority names precisely and limits sprint results to open work", () => {
    assert.equal(matchesQuickFilter(item({ key: "A-1", summary: "Critical", priority: "Critical" }), "high", now), true);
    assert.equal(matchesQuickFilter(item({ key: "A-2", summary: "Low", priority: "Low" }), "high", now), false);
    assert.equal(matchesQuickFilter(item({ key: "A-3", summary: "Sprint", inSprint: true }), "sprint", now), true);
    assert.equal(matchesQuickFilter(item({ key: "A-4", summary: "Done", inSprint: true, statusCategory: "done" }), "sprint", now), false);
  });

  it("sorts due dates with undated issues last without mutating input", () => {
    const rows = [
      item({ key: "A-1", summary: "No date" }),
      item({ key: "A-2", summary: "Later", due: "2026-12-25" }),
      item({ key: "A-3", summary: "Earlier", due: "2026-12-20" }),
    ];
    assert.deepEqual(sortIssues(rows, "due", now).map((row) => row.key), ["A-3", "A-2", "A-1"]);
    assert.equal(rows[0].key, "A-1");
  });

  it("sorts titles and updates and breaks ties consistently", () => {
    const rows = [
      item({ key: "A-2", summary: "Zebra", updated: "2026-12-21T10:00:00Z" }),
      item({ key: "A-1", summary: "Alpha", updated: "2026-12-20T10:00:00Z" }),
    ];
    assert.equal(sortIssues(rows, "title", now)[0].key, "A-1");
    assert.equal(sortIssues(rows, "updated", now)[0].key, "A-2");
    const tied = [item({ key: "A-2", summary: "Same" }), item({ key: "A-1", summary: "Same" })];
    assert.deepEqual(sortIssues(tied, "attention", now).map((row) => row.key), ["A-1", "A-2"]);
  });
});

describe("expanded Jira workspace", () => {
  it("rejects unknown actions, malformed keys, IDs, and oversized JQL", async () => {
    const { parseExplorerQuery } = await import("./workspace-model.ts");
    assert.throws(() => parseExplorerQuery(new URLSearchParams({ action: "delete" })));
    assert.throws(() => parseExplorerQuery(new URLSearchParams({ action: "board", target: "../1" })));
    assert.throws(() => parseExplorerQuery(new URLSearchParams({ action: "project", target: 'A" OR 1=1' })));
    assert.throws(() => parseExplorerQuery(new URLSearchParams({ action: "search", jql: "x".repeat(4001) })));
    assert.equal(parseExplorerQuery(new URLSearchParams({ action: "search", jql: "project = TEST" })).jql, "project = TEST");
  });

  it("pages Cloud projects and normalizes drill-down targets", async () => {
    const { executeWorkspace } = await import("./jira-workspace.ts");
    const result = await executeWorkspace({ action: "projects", target: "", cursor: "50", jql: "" }, async (path) => {
      assert.equal(path, "/rest/api/3/project/search?maxResults=50&startAt=50");
      return { values: [{ id: "1", key: "TEST", name: "Test project" }], total: 100, isLast: false };
    }, "cloud");
    assert.equal(result.next, "51");
    assert.equal(result.rows[0].target, "TEST");
    assert.equal(result.rows[0].action, "project");
  });

  it("supports unpaginated Data Center project responses", async () => {
    const { executeWorkspace } = await import("./jira-workspace.ts");
    const result = await executeWorkspace({ action: "projects", target: "", cursor: "", jql: "" }, async (path) => {
      assert.ok(path.startsWith("/rest/api/2/project?"));
      return [{ id: "1", key: "TEST", name: "Test project" }];
    }, "server");
    assert.equal(result.total, 1);
    assert.equal(result.next, null);
  });

  it("uses enhanced Cloud board endpoints, field discovery, and configured columns", async () => {
    const { executeWorkspace } = await import("./jira-workspace.ts");
    const result = await executeWorkspace({ action: "board", target: "42", cursor: "opaque-token", jql: "" }, async (path) => {
      if (path.endsWith("/field")) return [{ id: "customfield_777", name: "Story Points", schema: { custom: "com.pyxis:gh-story-points" } }];
      if (path.endsWith("/configuration")) return { columnConfig: { columns: [{ name: "Doing", statuses: [{ id: "3" }] }] } };
      const url = new URL(path, "https://jira.example.com");
      assert.equal(url.pathname, "/rest/software/1.0/board/42/issue");
      assert.equal(url.searchParams.get("nextPageToken"), "opaque-token");
      assert.ok(url.searchParams.get("fields")?.includes("customfield_777"));
      return { issues: [{ key: "TEST-1", fields: { summary: "Work", customfield_777: 8, status: { id: "3", name: "Building", statusCategory: { key: "indeterminate" } }, timespent: 3600 } }], nextPageToken: "next-token" };
    }, "cloud");
    assert.equal(result.issues[0].storyPoints, 8);
    assert.equal(result.issues[0].spentSeconds, 3600);
    assert.equal(result.columns?.[0].name, "Doing");
    assert.equal(result.next, "next-token");
  });

  it("uses offset pagination and legacy epic fields on Data Center", async () => {
    const { executeWorkspace } = await import("./jira-workspace.ts");
    const result = await executeWorkspace({ action: "children", target: "TEST-1", cursor: "50", jql: "" }, async (path) => {
      if (path.endsWith("/field")) return [{ id: "customfield_999", schema: { custom: "com.pyxis:gh-epic-link" } }];
      const url = new URL(path, "https://jira.example.com");
      assert.equal(url.pathname, "/rest/api/2/search");
      assert.equal(url.searchParams.get("startAt"), "50");
      assert.ok(url.searchParams.get("jql")?.includes('cf[999] = "TEST-1"'));
      return { issues: [{ key: "TEST-2", fields: { customfield_999: "TEST-1" } }], total: 51 };
    }, "server");
    assert.equal(result.issues[0].parentKey, "TEST-1");
    assert.equal(result.next, null);
  });

  it("preserves custom JQL and does not expose arbitrary Jira paths", async () => {
    const { executeWorkspace } = await import("./jira-workspace.ts");
    const jql = 'project = TEST AND summary ~ "hello world"';
    const result = await executeWorkspace({ action: "search", target: "", cursor: "", jql }, async (path) => {
      if (path.endsWith("/field")) throw new Error("No metadata");
      const url = new URL(path, "https://jira.example.com");
      assert.equal(url.pathname, "/rest/api/3/search/jql");
      assert.equal(url.searchParams.get("jql"), jql);
      return { issues: [], isLast: true };
    }, "cloud");
    assert.ok(result.notices.some((notice) => notice.includes("metadata")));
    assert.equal(result.next, null);
  });

  it("reads paginated history and worklogs", async () => {
    const { executeWorkspace } = await import("./jira-workspace.ts");
    const history = await executeWorkspace({ action: "activity", target: "TEST-1", cursor: "", jql: "" }, async () => ({
      values: [{ id: "1", author: { displayName: "Avery" }, created: "2026-12-21", items: [{ field: "assignee", fromString: null, toString: "Avery" }] }], total: 2,
    }), "cloud");
    assert.equal(history.next, "1");
    assert.equal(history.rows[0].cells["assignee (1)"], "Empty → Avery");
    const logs = await executeWorkspace({ action: "worklogs", target: "TEST-1", cursor: "", jql: "" }, async () => ({
      worklogs: [{ id: "1", author: { displayName: "Avery" }, timeSpentSeconds: 7200, comment: "Delivery work" }], total: 1,
    }), "server");
    assert.equal(logs.rows[0].cells.Hours, "2.00");
    assert.equal(logs.next, null);
  });

  it("propagates permission errors instead of returning an empty success", async () => {
    const { executeWorkspace } = await import("./jira-workspace.ts");
    const { JiraRequestError } = await import("./jira.ts");
    await assert.rejects(() => executeWorkspace({ action: "boards", target: "", cursor: "", jql: "" }, async () => {
      throw new JiraRequestError(403, "Forbidden");
    }, "cloud"), (error: unknown) => error instanceof JiraRequestError && error.status === 403);
  });

  it("derives workload and trends without counting completed issues as overdue", async () => {
    const { issueReport } = await import("./workspace-model.ts");
    const rows = [
      item({ key: "A-1", summary: "Open", due: "2026-12-20", created: "2026-12-21T10:00:00Z", spentSeconds: 7200 }),
      item({ key: "A-2", summary: "Done", due: "2026-12-20", statusCategory: "done", resolved: "2026-12-21T11:00:00Z" }),
    ];
    const report = issueReport(rows, now);
    assert.equal(report.groups[0][1].open, 1);
    assert.equal(report.groups[0][1].overdue, 1);
    assert.equal(report.groups[0][1].hours, 2);
    assert.equal(report.days.find(([date]) => date === "2026-12-21")?.[1].resolved, 1);
  });

  it("calculates cycle time only from observed in-progress transitions", async () => {
    const { cycleDays } = await import("./workspace-model.ts");
    const issue = item({ key: "A-1", summary: "Done", resolved: "2026-12-21T10:00:00Z" });
    assert.equal(cycleDays(issue, [], ["Building"]), null);
    assert.equal(cycleDays(issue, [{ id: "1", created: "2026-12-19T10:00:00Z", items: [{ field: "status", toString: "Building" }] }], ["Building"]), 2);
  });

  it("excludes truncated history from reported cycle time", async () => {
    const { executeWorkspace } = await import("./jira-workspace.ts");
    const result = await executeWorkspace({ action: "reports", target: "", cursor: "", jql: "" }, async (path) => {
      if (path.endsWith("/field")) return [];
      if (path.endsWith("/status")) return [{ name: "Building", statusCategory: { key: "indeterminate" } }];
      if (path.includes("/changelog")) return { total: 101, values: [{ id: "1", created: "2026-12-19", items: [{ field: "status", toString: "Building" }] }] };
      return { isLast: true, issues: [{ key: "TEST-1", fields: { resolutiondate: "2026-12-21", status: { statusCategory: { key: "done" } } } }] };
    }, "cloud");
    assert.equal(result.metrics?.find((metric) => metric.label === "Average cycle days")?.value, "Unavailable");
    assert.equal(result.metrics?.find((metric) => metric.label === "Cycle sample")?.value, "0 of 1 checked");
  });

  it("keeps demo JQL honest and demo project drill-downs working", async () => {
    const { sampleWorkspace } = await import("./workspace-sample.ts");
    const result = sampleWorkspace({ action: "search", target: "", cursor: "", jql: "project = PRIVATE" });
    assert.equal(result.issues.length, 0);
    assert.ok(result.notices.some((notice) => notice.includes("Connect Jira")));
    const project = sampleWorkspace({ action: "project", target: "ATLAS", cursor: "", jql: "" });
    assert.ok(project.issues.length > 0);
    assert.ok(project.issues.every((issue) => issue.projectKey === "ATLAS"));
  });
});

describe("workspace edge cases", () => {
  it("rejects incomplete history keys before making requests", async () => {
    const { parseExplorerQuery } = await import("./workspace-model.ts");
    assert.throws(() => parseExplorerQuery(new URLSearchParams({ action: "activity", target: "TEST" })));
    assert.equal(parseExplorerQuery(new URLSearchParams({ action: "activity", target: "A-1" })).target, "A-1");
  });

  it("accepts a complete Cloud history without a total for cycle sampling", async () => {
    const { executeWorkspace } = await import("./jira-workspace.ts");
    const result = await executeWorkspace({ action: "reports", target: "", cursor: "", jql: "" }, async (path) => {
      if (path.endsWith("/field")) return [];
      if (path.endsWith("/status")) return [{ name: "Building", statusCategory: { key: "indeterminate" } }];
      if (path.includes("/changelog")) return { isLast: true, values: [{ id: "1", created: "2026-12-19T10:00:00Z", items: [{ field: "status", toString: "Building" }] }] };
      return { isLast: true, issues: [{ key: "TEST-1", fields: { resolutiondate: "2026-12-21T10:00:00Z", status: { statusCategory: { key: "done" } } } }] };
    }, "cloud");
    assert.equal(result.metrics?.find((metric) => metric.label === "Average cycle days")?.value, "2.0");
    assert.equal(result.metrics?.find((metric) => metric.label === "Cycle sample")?.value, "1 of 1 checked");
  });

  it("stops a repeated Cloud cursor", async () => {
    const { executeWorkspace } = await import("./jira-workspace.ts");
    const result = await executeWorkspace({ action: "search", target: "", cursor: "same", jql: "" }, async (path) =>
      path.endsWith("/field") ? [] : { issues: [{ key: "TEST-1" }], nextPageToken: "same" }, "cloud");
    assert.equal(result.next, null);
    assert.ok(result.notices.some((notice) => notice.includes("repeated")));
  });

  it("reads Cloud sprint metadata and uses the current Software endpoint", async () => {
    const { executeWorkspace } = await import("./jira-workspace.ts");
    const result = await executeWorkspace({ action: "sprint", target: "7", cursor: "", jql: "" }, async (path) => {
      if (path.endsWith("/field")) return [];
      if (path === "/rest/agile/1.0/sprint/7") return { name: "Sprint Seven", goal: "Ship checkout", state: "active" };
      assert.ok(path.startsWith("/rest/software/1.0/sprint/7/issue?"));
      return { issues: [], isLast: true };
    }, "cloud");
    assert.equal(result.title, "Sprint Seven");
    assert.ok(result.description.includes("Ship checkout"));
  });

  it("pages releases without losing release state and date", async () => {
    const { executeWorkspace } = await import("./jira-workspace.ts");
    const result = await executeWorkspace({ action: "releases", target: "TEST", cursor: "", jql: "" }, async (path) => {
      assert.ok(path.startsWith("/rest/api/3/project/TEST/version?"));
      return { values: [{ id: "1", name: "v1", released: true, releaseDate: "2026-12-21" }], isLast: true };
    }, "cloud");
    assert.equal(result.rows[0].cells.Released, "Yes");
    assert.equal(result.rows[0].cells["Release date"], "2026-12-21");
    assert.equal(result.next, null);
  });
});

describe("historical overdue trend", () => {
  it("reconstructs old due dates and completion status", async () => {
    const { historicalOverdue } = await import("./workspace-model.ts");
    const issue = item({ key: "A-1", summary: "Rescheduled", status: "Building", statusCategory: "indeterminate", due: "2026-12-25", created: "2026-12-01T00:00:00Z" });
    const history = [{ id: "1", created: "2026-12-20T12:00:00Z", items: [{ field: "duedate", from: "2026-12-10", fromString: "10/Dec/26", toString: "25/Dec/26" }] }];
    const trend = historicalOverdue(issue, history, { Building: "indeterminate" }, now)!;
    assert.equal(trend.find((entry) => entry.day === "2026-12-19")?.overdue, true);
    assert.equal(trend.find((entry) => entry.day === "2026-12-21")?.overdue, false);
    const done = { ...issue, status: "Done", statusCategory: "done" as const, due: "2026-12-10" };
    const finished = historicalOverdue(done, [{ id: "2", created: "2026-12-18T10:00:00Z", items: [{ field: "status", fromString: "Building", toString: "Done" }] }], { Building: "indeterminate", Done: "done" }, now)!;
    assert.equal(finished.find((entry) => entry.day === "2026-12-17")?.overdue, true);
    assert.equal(finished.find((entry) => entry.day === "2026-12-19")?.overdue, false);
  });

  it("excludes ambiguous historical dates and unmapped historical statuses", async () => {
    const { historicalOverdue } = await import("./workspace-model.ts");
    const issue = item({ key: "A-1", summary: "Unknown history", created: "2026-12-01T00:00:00Z" });
    assert.equal(historicalOverdue(issue, [{ id: "1", created: "2026-12-20", items: [{ field: "duedate", fromString: "10/Dec/26" }] }], {}, now), null);
    assert.equal(historicalOverdue(issue, [{ id: "2", created: "2026-12-20", items: [{ field: "status", fromString: "Removed status" }] }], {}, now), null);
  });
});
