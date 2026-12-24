import { sampleDashboard, sampleDetail } from "./sample.ts";
import { emptyExplorer, issueReport, type ExplorerQuery, type ExplorerRow } from "./workspace-model.ts";
import type { WorkItem } from "./types";

// Demo-only enrichment: parent links, estimates and points so hierarchy, time and
// anomaly views have something to show. Live mode reads all of this from Jira.
const H = 3600;
const OVERLAY: Record<string, Partial<WorkItem>> = {
  "ATLAS-241": { parentKey: "ATLAS-100", estimateSeconds: 8 * H, spentSeconds: 14 * H, remainingSeconds: 4 * H, storyPoints: 5 },
  "ATLAS-198": { parentKey: "ATLAS-100", estimateSeconds: 16 * H, spentSeconds: 6 * H, remainingSeconds: 10 * H, storyPoints: 8 },
  "ATLAS-260": { parentKey: "ATLAS-100", storyPoints: 2 },
  "ATLAS-188": { parentKey: "ATLAS-100", estimateSeconds: 10 * H, spentSeconds: 9 * H, remainingSeconds: 0, storyPoints: 5 },
  "ATLAS-176": { parentKey: "ATLAS-120", estimateSeconds: 12 * H, spentSeconds: 9 * H, remainingSeconds: 3 * H, storyPoints: null },
  "ATLAS-255": { parentKey: "ATLAS-120", storyPoints: 2 },
  "ATLAS-150": { parentKey: "ATLAS-130", estimateSeconds: 3 * H, spentSeconds: 2 * H, remainingSeconds: 0, storyPoints: 3 },
  "NORTH-17": { parentKey: "NORTH-5", estimateSeconds: 6 * H, spentSeconds: 0, remainingSeconds: 6 * H, storyPoints: 5 },
  "NORTH-31": { parentKey: "NORTH-5", storyPoints: 3 },
  "NORTH-44": { parentKey: "NORTH-5", storyPoints: 1 },
  "NORTH-9": { parentKey: "NORTH-5", estimateSeconds: 4 * H, spentSeconds: 4.5 * H, remainingSeconds: 0, storyPoints: 2 },
  "NORTH-22": { parentKey: "NORTH-5", storyPoints: 3 },
  "LUMEN-88": { parentKey: "LUMEN-50", estimateSeconds: 4 * H, spentSeconds: 2 * H, remainingSeconds: 2 * H, storyPoints: 3 },
  "LUMEN-102": { parentKey: "LUMEN-50", estimateSeconds: 6 * H, spentSeconds: 5 * H, remainingSeconds: 2 * H, storyPoints: 3 },
  "LUMEN-90": { parentKey: "LUMEN-50", storyPoints: 1 },
  "LUMEN-110": { parentKey: "LUMEN-50", storyPoints: 2 },
  "LUMEN-70": { parentKey: "LUMEN-50", storyPoints: 3 },
  "LUMEN-61": { parentKey: "LUMEN-50", estimateSeconds: 5 * H, spentSeconds: 7 * H, remainingSeconds: 0, storyPoints: 3 },
  "OPS-42": { parentKey: "OPS-1", estimateSeconds: 3 * H, spentSeconds: 4.5 * H, remainingSeconds: 0.5 * H, storyPoints: 2 },
  "OPS-12": { parentKey: "OPS-1", storyPoints: 3 },
  "OPS-7": { parentKey: "OPS-1", storyPoints: 1 },
  "OPS-3": { parentKey: "OPS-1", estimateSeconds: 4 * H, spentSeconds: 3 * H, remainingSeconds: 0, storyPoints: 2 },
};

function extras(base: WorkItem, now: Date): WorkItem[] {
  const iso = (days: number) => new Date(now.getTime() + days * 86_400_000).toISOString();
  const node = (patch: Partial<WorkItem> & Pick<WorkItem, "key" | "summary" | "type" | "projectKey" | "projectName">): WorkItem => ({
    ...base, id: patch.key, status: "In Progress", statusCategory: "indeterminate", priority: "Medium", assignee: "Avery Chen", labels: [],
    created: iso(-45), updated: iso(-3), due: null, resolved: null, inSprint: false, parentKey: null, description: "", components: [], versions: [], resolution: null,
    estimateSeconds: null, spentSeconds: null, remainingSeconds: null, storyPoints: null, ...patch,
  });
  return [
    node({ key: "PLAN-1", summary: "Reliable revenue in Q1", type: "Initiative", projectKey: "PLAN", projectName: "Planning", assignee: "Mina Ortiz" }),
    node({ key: "PLAN-2", summary: "A delightful mobile experience", type: "Initiative", projectKey: "PLAN", projectName: "Planning", assignee: "Jordan Blake" }),
    node({ key: "ATLAS-100", summary: "Payments hardening", type: "Epic", projectKey: "ATLAS", projectName: "Atlas", parentKey: "PLAN-1", due: iso(10).slice(0, 10) }),
    node({ key: "ATLAS-120", summary: "Invoice platform split", type: "Epic", projectKey: "ATLAS", projectName: "Atlas", parentKey: "PLAN-1", due: iso(2).slice(0, 10) }),
    node({ key: "ATLAS-130", summary: "Tax quote caching", type: "Epic", projectKey: "ATLAS", projectName: "Atlas", parentKey: "PLAN-1" }),
    node({ key: "NORTH-5", summary: "Warehouse accuracy", type: "Epic", projectKey: "NORTH", projectName: "North", parentKey: "PLAN-1", status: "To Do", statusCategory: "new", assignee: "Samir Shah" }),
    node({ key: "LUMEN-50", summary: "Spring app release", type: "Epic", projectKey: "LUMEN", projectName: "Lumen", parentKey: "PLAN-2" }),
    node({ key: "LUMEN-40", summary: "Tablet layout", type: "Epic", projectKey: "LUMEN", projectName: "Lumen", parentKey: "PLAN-2", status: "To Do", statusCategory: "new", assignee: "Jordan Blake" }),
    node({ key: "OPS-1", summary: "Platform hygiene", type: "Epic", projectKey: "OPS", projectName: "Ops", status: "Done", statusCategory: "done", resolution: "Done", resolved: iso(-6) }),
    node({ key: "ATLAS-242", summary: "Add an idempotency key to retries", type: "Sub-task", projectKey: "ATLAS", projectName: "Atlas", parentKey: "ATLAS-241", status: "Done", statusCategory: "done", resolution: "Done", resolved: iso(-4) }),
    node({ key: "ATLAS-243", summary: "Configurable retry backoff", type: "Sub-task", projectKey: "ATLAS", projectName: "Atlas", parentKey: "ATLAS-241", assignee: null, updated: iso(-1) }),
    node({ key: "ATLAS-244", summary: "Alert on double charges", type: "Sub-task", projectKey: "ATLAS", projectName: "Atlas", parentKey: "ATLAS-241", status: "To Do", statusCategory: "new" }),
    node({ key: "LUMEN-89", summary: "Name the crash-log data type", type: "Sub-task", projectKey: "LUMEN", projectName: "Lumen", parentKey: "LUMEN-88", status: "To Do", statusCategory: "new", assignee: "Mina Ortiz" }),
    node({ key: "NORTH-18", summary: "Replay missed weekend orders", type: "Sub-task", projectKey: "NORTH", projectName: "North", parentKey: "NORTH-17", status: "Done", statusCategory: "done", resolution: null }),
  ];
}

function sampleActivity(issue: WorkItem, now: Date): ExplorerRow[] {
  const at = (days: number, hour: number) => { const date = new Date(now); date.setUTCDate(date.getUTCDate() + days); date.setUTCHours(hour, 12, 0, 0); return date.toISOString(); };
  const created = Math.round((Date.parse(issue.created) - now.getTime()) / 86_400_000);
  const steps: { who: string; day: number; cells: Record<string, string> }[] = [
    { who: issue.reporter ?? "Avery Chen", day: created, cells: { "status (1)": "Empty → To Do", "assignee (2)": `Empty → ${issue.assignee ?? "Unassigned"}` } },
    { who: "Mina Ortiz", day: created + 1, cells: { "priority (1)": `Medium → ${issue.priority}` } },
  ];
  if (issue.statusCategory !== "new") steps.push({ who: issue.assignee ?? "Avery Chen", day: created + 2, cells: { "status (1)": "To Do → In Progress" } });
  if (issue.key === "LUMEN-88" || issue.key === "ATLAS-241") {
    steps.push({ who: "Jordan Blake", day: created + 4, cells: { "status (1)": "In Progress → To Do" } });
    steps.push({ who: issue.assignee ?? "Avery Chen", day: created + 5, cells: { "status (1)": "To Do → In Progress", "assignee (2)": `Jordan Blake → ${issue.assignee ?? "Avery Chen"}` } });
    steps.push({ who: "Mina Ortiz", day: created + 6, cells: { "duedate (1)": "Empty → " + (issue.due ?? "2026-01-01") } });
  }
  if (issue.status !== "In Progress" && issue.statusCategory !== "new") steps.push({ who: issue.assignee ?? "Avery Chen", day: Math.round((Date.parse(issue.updated) - now.getTime()) / 86_400_000), cells: { "status (1)": `In Progress → ${issue.status}` } });
  if (issue.labels.length) steps.push({ who: "Avery Chen", day: created + 3, cells: { "labels (1)": "Empty → " + issue.labels.join(" ") } });
  return steps.sort((a, b) => b.day - a.day).map((step, index) => ({ id: "demo-" + index, title: step.who, subtitle: at(Math.min(0, step.day), 9 + index), cells: step.cells }));
}

export function sampleWorkspace(query: ExplorerQuery) {
  const data = sampleDashboard();
  const now = new Date(data.fetchedAt);
  const issues = [...new Map([...data.issues, ...data.waiting, ...data.watching, ...data.shipped, ...data.library].map((issue) => [issue.key, { ...issue, ...OVERLAY[issue.key] }])).values()];
  const everything = [...issues, ...extras(issues[0], now)];
  const projects = [...new Map(issues.map((issue) => [issue.projectKey, issue.projectName])).entries()];
  const result = emptyExplorer(query.action);
  result.notices = ["Demo data. Connect Jira to read your actual projects, boards, sprints, history, and worklogs."];
  if (query.action === "projects") {
    result.title = "Projects";
    result.rows = projects.map(([key, name]) => ({ id: key, title: name, subtitle: key, cells: { Type: "Software" }, action: "project", target: key }));
  } else if (query.action === "boards") {
    result.title = "Boards";
    result.rows = projects.map(([key, name], index) => ({ id: String(index + 1), title: name + " board", subtitle: key, cells: { Type: "Scrum · example" }, action: "board", target: String(index + 1) }));
  } else if (query.action === "sprints") {
    result.title = "Sprints";
    result.rows = [{ id: query.target, title: "Example active sprint", subtitle: "Resolve the highest-priority delivery work.", cells: { State: "active" }, action: "sprint", target: query.target }];
  } else if (query.action === "releases") {
    result.title = "Releases";
    const names = [...new Set(issues.filter((issue) => issue.projectKey === query.target).flatMap((issue) => issue.versions))];
    result.rows = names.map((name) => ({ id: name, title: name, cells: { Released: "Not supplied in demo" } }));
  } else if (query.action === "epics") {
    result.title = "Epics";
    result.issues = everything.filter((issue) => issue.type === "Epic");
    result.rows = result.issues.map((issue) => ({ id: issue.key, title: issue.summary, subtitle: issue.key, cells: { Status: issue.status, Owner: issue.assignee }, action: "children", target: issue.key }));
    result.tree = everything;
  } else if (query.action === "activity") {
    result.title = "Activity · " + query.target;
    result.description = "Illustrative history generated for the demo; connect Jira for the real audit trail.";
    const issue = everything.find((item) => item.key === query.target);
    if (issue) result.rows = sampleActivity(issue, now);
    else if (sampleDetail(query.target)) result.rows = [];
  } else if (query.action === "worklogs") {
    result.title = "Worklogs · " + query.target;
    result.notices.push("The sample has no worklogs. Live mode reads time entries from Jira.");
  } else if (query.action === "search" && query.jql) {
    result.title = "JQL search";
    result.notices.push("Custom JQL runs against a connected Jira site. Connect Jira to execute this query.");
  } else {
    result.issues = (query.action === "children" ? everything : issues).filter((issue) => {
      if (query.action === "project") return issue.projectKey === query.target;
      if (["board", "backlog", "sprint"].includes(query.action)) return issue.projectKey === projects[Number(query.target) - 1]?.[0] && (query.action === "sprint" ? issue.inSprint : query.action === "backlog" ? !issue.inSprint && issue.statusCategory !== "done" : true);
      if (query.action === "children") return issue.parentKey === query.target;
      if (query.action === "time") return (issue.spentSeconds ?? 0) > 0 || (issue.estimateSeconds ?? 0) > 0;
      return true;
    });
    if (query.action === "reports") {
      const report = issueReport(result.issues);
      result.rows = report.groups.map(([name, group]) => ({ id: name, title: name, cells: { Open: group.open, Overdue: group.overdue, Completed: group.done } }));
      result.rows.push(...report.days.map(([day, counts]) => ({ id: day, title: day, subtitle: "Daily trend", cells: { Created: counts.created, Resolved: counts.resolved } })));
      result.metrics = [{ label: "Issues in sample", value: result.issues.length }, { label: "Cycle time", value: "No history in sample" }];
    } else if (["project", "sprint", "children"].includes(query.action)) {
      const done = result.issues.filter((issue) => issue.statusCategory === "done").length;
      result.metrics = [{ label: "Loaded issues", value: result.issues.length }, { label: "Completed", value: done }, { label: "Completion", value: result.issues.length ? Math.round(done / result.issues.length * 100) + "%" : "—" }];
    }
  }
  result.total = result.rows.length || result.issues.length;
  return result;
}
