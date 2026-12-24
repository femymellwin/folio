import type { DashboardData, IssueDetail, StatusCategory, WorkItem } from "./types";

export function sampleDashboard(now = new Date()): DashboardData {
  const work = (input: ItemInput): WorkItem => ({
    id: input.key,
    key: input.key,
    summary: input.summary,
    status: input.status,
    statusCategory: input.statusCategory,
    priority: input.priority,
    type: input.type ?? "Story",
    projectKey: input.projectKey,
    projectName: input.projectName,
    assignee: input.assignee ?? "Avery Chen",
    reporter: input.reporter ?? "Avery Chen",
    labels: input.labels ?? [],
    created: shift(now, input.createdDays, 9),
    updated: shift(now, input.updatedDays, 15),
    due: input.dueDays === undefined || input.dueDays === null ? null : dayStamp(now, input.dueDays),
    resolved: input.resolvedDays === undefined || input.resolvedDays === null ? null : shift(now, input.resolvedDays, 17),
    inSprint: input.inSprint ?? false,
    parentKey: input.parentKey ?? null,
    description: input.description ?? "",
    components: input.components ?? [],
    versions: input.versions ?? [],
    resolution: input.statusCategory === "done" ? "Done" : null,
  });

  const desk: Omit<DashboardData, "watching" | "library" | "libraryTotal"> = {
    mode: "sample",
    site: "https://northwind.atlassian.net",
    email: "avery.chen@northwind.example",
    fetchedAt: now.toISOString(),
    user: { displayName: "Avery Chen", accountId: null },
    issues: [
      work({
        key: "ATLAS-241",
        summary: "Payments retry storm on checkout",
        status: "In Progress",
        statusCategory: "indeterminate",
        priority: "Highest",
        projectKey: "ATLAS",
        projectName: "Atlas",
        labels: ["payments"],
        description: "Checkout retries pile up after a card decline and the customer is charged twice.",
        createdDays: -20,
        updatedDays: -2,
        dueDays: -3,
        inSprint: true,
      }),
      work({
        key: "LUMEN-88",
        summary: "App Store review blocked on the privacy label",
        status: "Blocked",
        statusCategory: "indeterminate",
        priority: "High",
        projectKey: "LUMEN",
        projectName: "Lumen",
        labels: ["privacy"],
        components: ["Release"],
        description:
          "Review asked for a privacy nutrition label before the binary can go out. The label is drafted. The blocker is a missing data type for the crash log.",
        createdDays: -15,
        updatedDays: -9,
        dueDays: -1,
      }),
      work({
        key: "NORTH-17",
        summary: "Warehouse sync misses weekend orders",
        status: "To Do",
        statusCategory: "new",
        priority: "Highest",
        projectKey: "NORTH",
        projectName: "North",
        createdDays: -6,
        updatedDays: -1,
        dueDays: 0,
      }),
      work({
        key: "ATLAS-198",
        summary: "Migrate billing webhooks to signed payloads",
        status: "In Progress",
        statusCategory: "indeterminate",
        priority: "High",
        projectKey: "ATLAS",
        projectName: "Atlas",
        createdDays: -30,
        updatedDays: -12,
        inSprint: true,
      }),
      work({
        key: "OPS-42",
        summary: "Rotate the stale deploy tokens",
        status: "In Review",
        statusCategory: "indeterminate",
        priority: "Medium",
        type: "Task",
        projectKey: "OPS",
        projectName: "Ops",
        createdDays: -4,
        updatedDays: 0,
        dueDays: 2,
      }),
      work({
        key: "LUMEN-102",
        summary: "Offline queue drops photo uploads",
        status: "In Progress",
        statusCategory: "indeterminate",
        priority: "Medium",
        type: "Bug",
        projectKey: "LUMEN",
        projectName: "Lumen",
        createdDays: -8,
        updatedDays: -1,
        dueDays: 5,
        inSprint: true,
      }),
      work({
        key: "ATLAS-255",
        summary: "Empty state for archived projects",
        status: "To Do",
        statusCategory: "new",
        priority: "Low",
        projectKey: "ATLAS",
        projectName: "Atlas",
        createdDays: -11,
        updatedDays: -2,
        dueDays: 9,
      }),
      work({
        key: "NORTH-31",
        summary: "Backfill customer region on accounts",
        status: "To Do",
        statusCategory: "new",
        priority: "Medium",
        projectKey: "NORTH",
        projectName: "North",
        createdDays: -40,
        updatedDays: -16,
      }),
      work({
        key: "OPS-12",
        summary: "Patch the image build for the base-layer CVE",
        status: "To Do",
        statusCategory: "new",
        priority: "High",
        type: "Bug",
        projectKey: "OPS",
        projectName: "Ops",
        labels: ["security"],
        createdDays: -5,
        updatedDays: -3,
        dueDays: 1,
      }),
      work({
        key: "LUMEN-90",
        summary: "Settings screen uses the wrong type ramp",
        status: "To Do",
        statusCategory: "new",
        priority: "Low",
        projectKey: "LUMEN",
        projectName: "Lumen",
        createdDays: -9,
        updatedDays: -3,
      }),
      work({
        key: "ATLAS-176",
        summary: "Split the invoice PDF worker from the API",
        status: "In Progress",
        statusCategory: "indeterminate",
        priority: "Medium",
        projectKey: "ATLAS",
        projectName: "Atlas",
        createdDays: -7,
        updatedDays: 0,
        dueDays: 4,
        inSprint: true,
      }),
      work({
        key: "NORTH-44",
        summary: "Document the nightly reconcile",
        status: "To Do",
        statusCategory: "new",
        priority: "Low",
        type: "Task",
        projectKey: "NORTH",
        projectName: "North",
        createdDays: -18,
        updatedDays: -4,
      }),
      work({
        key: "OPS-7",
        summary: "Close the orphaned staging database",
        status: "To Do",
        statusCategory: "new",
        priority: "Medium",
        type: "Task",
        projectKey: "OPS",
        projectName: "Ops",
        createdDays: -25,
        updatedDays: -8,
        dueDays: -6,
      }),
      work({
        key: "LUMEN-110",
        summary: "Haptics on pull to refresh",
        status: "To Do",
        statusCategory: "new",
        priority: "Medium",
        projectKey: "LUMEN",
        projectName: "Lumen",
        createdDays: -3,
        updatedDays: -2,
        dueDays: 12,
      }),
    ],
    waiting: [
      work({
        key: "ATLAS-260",
        summary: "Confirm tax rounding with finance",
        status: "In Review",
        statusCategory: "indeterminate",
        priority: "High",
        projectKey: "ATLAS",
        projectName: "Atlas",
        assignee: "Mina Ortiz",
        createdDays: -6,
        updatedDays: -1,
      }),
      work({
        key: "LUMEN-70",
        summary: "Design review for the new tab bar",
        status: "In Progress",
        statusCategory: "indeterminate",
        priority: "Medium",
        projectKey: "LUMEN",
        projectName: "Lumen",
        assignee: "Jordan Blake",
        createdDays: -12,
        updatedDays: -4,
      }),
      work({
        key: "NORTH-22",
        summary: "Legal hold flag on export",
        status: "To Do",
        statusCategory: "new",
        priority: "High",
        projectKey: "NORTH",
        projectName: "North",
        assignee: "Samir Shah",
        createdDays: -9,
        updatedDays: -7,
      }),
    ],
    shipped: [
      work({
        key: "ATLAS-188",
        summary: "Ship the dunning email for failed renewals",
        status: "Done",
        statusCategory: "done",
        priority: "High",
        projectKey: "ATLAS",
        projectName: "Atlas",
        createdDays: -21,
        updatedDays: -1,
        resolvedDays: -1,
      }),
      work({
        key: "LUMEN-61",
        summary: "Restore search on the order history",
        status: "Done",
        statusCategory: "done",
        priority: "Medium",
        type: "Bug",
        projectKey: "LUMEN",
        projectName: "Lumen",
        createdDays: -14,
        updatedDays: -3,
        resolvedDays: -3,
      }),
      work({
        key: "OPS-3",
        summary: "Move preview deploys onto the smaller runners",
        status: "Done",
        statusCategory: "done",
        priority: "Medium",
        type: "Task",
        projectKey: "OPS",
        projectName: "Ops",
        createdDays: -10,
        updatedDays: -5,
        resolvedDays: -5,
      }),
      work({
        key: "NORTH-9",
        summary: "Add region to the reconcile report",
        status: "Done",
        statusCategory: "done",
        priority: "Low",
        projectKey: "NORTH",
        projectName: "North",
        createdDays: -16,
        updatedDays: -8,
        resolvedDays: -8,
      }),
      work({
        key: "ATLAS-150",
        summary: "Cache the tax quote for an hour",
        status: "Done",
        statusCategory: "done",
        priority: "Medium",
        projectKey: "ATLAS",
        projectName: "Atlas",
        createdDays: -28,
        updatedDays: -12,
        resolvedDays: -12,
      }),
    ],
  };

  const library = [...desk.issues, ...desk.waiting].sort((a, b) => b.updated.localeCompare(a.updated));
  return {
    ...desk,
    watching: desk.waiting.slice(0, 1),
    library,
    libraryTotal: library.length,
  };
}

type ItemInput = {
  key: string;
  summary: string;
  status: string;
  statusCategory: StatusCategory;
  priority: string;
  type?: string;
  projectKey: string;
  projectName: string;
  assignee?: string | null;
  reporter?: string | null;
  labels?: string[];
  createdDays: number;
  updatedDays: number;
  dueDays?: number | null;
  resolvedDays?: number | null;
  inSprint?: boolean;
  parentKey?: string | null;
  description?: string;
  components?: string[];
  versions?: string[];
};

export function sampleDetail(key: string, now = new Date()): IssueDetail | null {
  const data = sampleDashboard(now);
  const item = [...data.issues, ...data.waiting, ...data.watching, ...data.shipped, ...data.library].find(
    (issue) => issue.key === key,
  );
  if (!item) return null;
  const comments =
    key === "LUMEN-88"
      ? [
          {
            id: "c1",
            author: "Mina Ortiz",
            created: shift(now, -2, 11),
            body: "The crash log is the only missing row. Once that data type is named, review can continue.",
          },
        ]
      : [];
  return {
    ...item,
    creator: item.reporter,
    environment: "",
    watches: 3,
    votes: 0,
    commentTotal: comments.length,
    comments,
    links: [],
    subtasks: [],
    attachments: key === "LUMEN-88" ? [{ name: "privacy-label.pdf", size: 184320, mime: "application/pdf" }] : [],
  };
}

function shift(now: Date, days: number, hour: number) {
  const date = new Date(now);
  date.setDate(date.getDate() + days);
  date.setHours(hour, 10, 0, 0);
  return date.toISOString();
}

function dayStamp(now: Date, days: number) {
  const date = new Date(now);
  date.setDate(date.getDate() + days);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}
