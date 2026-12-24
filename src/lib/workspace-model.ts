import type { WorkItem } from "./types";

export const WORKSPACE_VIEWS = ["projects", "boards", "epics", "activity", "time", "reports", "search"] as const;
export type WorkspaceView = typeof WORKSPACE_VIEWS[number];
export type ExplorerAction = WorkspaceView | "project" | "releases" | "board" | "backlog" | "sprints" | "sprint" | "children" | "worklogs";
export type ExplorerRow = {
  id: string; title: string; subtitle?: string;
  cells: Record<string, string | number | null>;
  action?: ExplorerAction; target?: string;
};
export type ExplorerResult = {
  title: string; description: string; rows: ExplorerRow[]; issues: WorkItem[];
  next: string | null; total: number | null;
  columns?: { name: string; statusIds: string[] }[];
  metrics?: { label: string; value: string | number }[];
  notices: string[];
  /** Epics view: every loaded node (ancestors, epics, children, sub-tasks) for a real hierarchy tree. */
  tree?: WorkItem[];
};
export type ExplorerQuery = { action: ExplorerAction; target: string; cursor: string; jql: string };
const ACTIONS = new Set<string>([...WORKSPACE_VIEWS, "project", "releases", "board", "backlog", "sprints", "sprint", "children", "worklogs"]);
export function parseExplorerQuery(params: URLSearchParams): ExplorerQuery {
  const action = params.get("action") ?? "projects";
  if (!ACTIONS.has(action)) throw new Error("Unknown workspace view.");
  const target = params.get("target") ?? "";
  if (["project", "releases", "children", "activity", "worklogs"].includes(action) && !/^[A-Z][A-Z0-9_]{0,30}(?:-\d{1,12})?$/.test(target)) throw new Error("Enter a valid project or issue key.");
  if (["children", "activity", "worklogs"].includes(action) && !/^[A-Z][A-Z0-9_]{0,30}-\d{1,12}$/.test(target)) throw new Error("Enter a complete issue key, such as ATLAS-241.");
  if (["board", "backlog", "sprints", "sprint"].includes(action) && !/^\d{1,12}$/.test(target)) throw new Error("Choose a valid board or sprint.");
  const cursor = params.get("cursor") ?? "";
  const jql = params.get("jql") ?? "";
  if (cursor.length > 4000 || jql.length > 4000) throw new Error("The search query is too long.");
  return { action: action as ExplorerAction, target, cursor, jql };
}
export function emptyExplorer(title: string): ExplorerResult {
  return { title, description: "", rows: [], issues: [], next: null, total: null, notices: [] };
}
export function issueReport(issues: WorkItem[], now = new Date()) {
  const groups = new Map<string, { total: number; open: number; overdue: number; done: number; hours: number }>();
  const days = new Map<string, { created: number; resolved: number }>();
  for (let i = 13; i >= 0; i--) {
    const date = new Date(now); date.setUTCDate(date.getUTCDate() - i);
    days.set(date.toISOString().slice(0, 10), { created: 0, resolved: 0 });
  }
  for (const issue of issues) {
    const person = issue.assignee ?? "Unassigned";
    const group = groups.get(person) ?? { total: 0, open: 0, overdue: 0, done: 0, hours: 0 };
    group.total++;
    if (issue.statusCategory === "done") group.done++;
    else {
      group.open++;
      if (issue.due && issue.due < now.toISOString().slice(0, 10)) group.overdue++;
    }
    group.hours += (issue.spentSeconds ?? 0) / 3600;
    groups.set(person, group);
    const created = days.get(issue.created.slice(0, 10)); if (created) created.created++;
    const resolved = issue.resolved ? days.get(issue.resolved.slice(0, 10)) : null; if (resolved) resolved.resolved++;
  }
  return { groups: [...groups], days: [...days] };
}
export type HistoryEntry = { id: string; created: string; author?: { displayName?: string }; items?: { field?: string; from?: string | null; fromString?: string | null; toString?: string | null }[] };
// A transparent definition: first transition to a configured in-progress status
// through the current resolution date. Reopened intervals are included.
export function cycleDays(issue: WorkItem, history: HistoryEntry[], inProgress: string[]) {
  if (!issue.resolved) return null;
  const starts = history.filter((entry) => entry.items?.some((change) => change.field === "status" && !!change.toString && inProgress.includes(change.toString)))
    .map((entry) => Date.parse(entry.created)).filter(Number.isFinite);
  if (!starts.length) return null;
  const duration = (Date.parse(issue.resolved) - Math.min(...starts)) / 86400000;
  return Number.isFinite(duration) && duration >= 0 ? duration : null;
}

export function historicalOverdue(
  issue: WorkItem,
  history: HistoryEntry[],
  categories: Record<string, string>,
  now = new Date(),
): { day: string; overdue: boolean }[] | null {
  const entries = [...history].sort((a, b) => Date.parse(b.created) - Date.parse(a.created));
  const created = Date.parse(issue.created);
  if (!Number.isFinite(created) || entries.some((entry) => !Number.isFinite(Date.parse(entry.created)))) return null;
  const result: { day: string; overdue: boolean }[] = [];
  for (let i = 13; i >= 0; i--) {
    const cutoff = new Date(now);
    cutoff.setUTCDate(cutoff.getUTCDate() - i);
    if (i !== 0) cutoff.setUTCHours(23, 59, 59, 999);
    const day = cutoff.toISOString().slice(0, 10);
    let status = issue.status;
    let due = issue.due;
    for (const entry of entries) {
      if (Date.parse(entry.created) <= cutoff.getTime()) continue;
      for (const change of entry.items ?? []) {
        if (change.field === "status") status = change.fromString ?? "";
        if (change.field === "duedate" || change.field === "Due Date") {
          const previous = change.from ?? change.fromString;
          if (previous && !/^\d{4}-\d{2}-\d{2}$/.test(previous)) return null;
          due = previous || null;
        }
      }
    }
    const category = status === issue.status ? issue.statusCategory : categories[status];
    if (created <= cutoff.getTime() && (!category || category === "undefined")) return null;
    result.push({ day, overdue: created <= cutoff.getTime() && category !== "done" && !!due && due < day });
  }
  return result;
}
