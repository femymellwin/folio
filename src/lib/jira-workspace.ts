import { FIELDS, JiraRequestError, jiraFetch, mapIssue, openClient, plainText } from "./jira.ts";
import type { LiveSession, WorkItem } from "./types";
import { historicalOverdue, cycleDays, emptyExplorer, issueReport, type ExplorerQuery, type ExplorerResult, type ExplorerRow, type HistoryEntry } from "./workspace-model.ts";

type Raw = Record<string, unknown>;
export const record = (value: unknown): Raw => value && typeof value === "object" && !Array.isArray(value) ? value as Raw : {};
const list = (value: unknown): Raw[] => Array.isArray(value) ? value.map(record) : [];
const text = (value: unknown, fallback = ""): string => typeof value === "string" ? value : typeof value === "number" ? String(value) : fallback;
const number = (value: unknown): number | null => typeof value === "number" && Number.isFinite(value) ? value : null;
export type JiraRead = (path: string) => Promise<unknown>;
export function nextOffset(raw: Raw, count: number, offset: number) {
  if (raw.isLast === true || !count) return null;
  const total = number(raw.total);
  if (total !== null) return offset + count < total ? String(offset + count) : null;
  const size = number(raw.maxResults);
  return raw.isLast === false || (size !== null && count >= size) ? String(offset + count) : null;
}
function offsetOf(cursor: string) {
  if (cursor && !/^\d{1,9}$/.test(cursor)) throw new JiraRequestError(400, "Invalid page.");
  return Number(cursor || 0);
}
export async function loadJiraWorkspace(auth: LiveSession, query: ExplorerQuery) {
  const client = await openClient(auth);
  return executeWorkspace(query, (path) => jiraFetch(auth.site, path, client.authorization), client.product);
}
export async function executeWorkspace(query: ExplorerQuery, get: JiraRead, product: "cloud" | "server"): Promise<ExplorerResult> {
  const { action, target, cursor } = query;
  const base = `/rest/api/${product === "cloud" ? "3" : "2"}`;
  const agile = "/rest/agile/1.0";
  const result = emptyExplorer(action[0].toUpperCase() + action.slice(1));
  const page = (path: string, extra: Record<string, string> = {}) => {
    const params = new URLSearchParams({ maxResults: "50", startAt: String(offsetOf(cursor)), ...extra });
    return get(`${path}?${params}`);
  };
  const collection = async (path: string, map: (row: Raw) => ExplorerRow, key = "values") => {
    const rawValue = await page(path);
    const raw = record(rawValue);
    const entries = Array.isArray(rawValue) ? list(rawValue) : list(raw[key]);
    result.rows = entries.map(map);
    result.total = Array.isArray(rawValue) ? entries.length : number(raw.total);
    result.next = Array.isArray(rawValue) ? null : nextOffset(raw, entries.length, offsetOf(cursor));
  };
  if (action === "projects") {
    await collection(product === "cloud" ? `${base}/project/search` : `${base}/project`, (row) => ({
      id: text(row.id), title: text(row.name), subtitle: text(row.key),
      cells: { Type: text(row.projectTypeKey), Lead: text(record(row.lead).displayName, "Not supplied") }, action: "project", target: text(row.key),
    }));
    result.description = "Projects visible to your Jira account. Open a project for its issues, status breakdown, and releases.";
    return result;
  }
  if (action === "boards") {
    await collection(`${agile}/board`, (row) => ({
      id: text(row.id), title: text(row.name), subtitle: text(record(row.location).projectName),
      cells: { Type: text(row.type) }, action: "board", target: text(row.id),
    }));
    result.description = "Choose a board to read its configured columns, backlog, and sprints.";
    return result;
  }
  if (action === "sprints") {
    await collection(`${agile}/board/${target}/sprint`, (row) => ({
      id: text(row.id), title: text(row.name), subtitle: text(row.goal),
      cells: { State: text(row.state), Start: text(row.startDate), End: text(row.endDate), Completed: text(row.completeDate) }, action: "sprint", target: text(row.id),
    }));
    result.description = "Sprint goals, dates, and completion. Sprint lists are available for Scrum boards.";
    return result;
  }
  if (action === "releases") {
    await collection(product === "cloud" ? `${base}/project/${target}/version` : `${base}/project/${target}/versions`, (row) => ({
      id: text(row.id), title: text(row.name), subtitle: text(row.description),
      cells: { Released: row.released === true ? "Yes" : "No", Archived: row.archived === true ? "Yes" : "No", "Release date": text(row.releaseDate, "Not set"), Start: text(row.startDate, "Not set") },
    }));
    return result;
  }
  if (action === "activity") {
    const startAt = offsetOf(cursor);
    let histories: Raw[];
    let raw: Raw;
    if (product === "cloud") {
      raw = record(await page(`${base}/issue/${target}/changelog`));
      histories = list(raw.values);
      result.next = nextOffset(raw, histories.length, startAt);
    } else {
      const issue = record(await get(`${base}/issue/${target}?fields=summary&expand=changelog`));
      raw = record(issue.changelog); histories = list(raw.histories);
      result.notices.push("Data Center returns an expanded history. Jira may limit it; this is not guaranteed to be a complete audit trail.");
    }
    result.total = number(raw.total);
    result.rows = histories.map((entry) => ({
      id: text(entry.id), title: text(record(entry.author).displayName, "Unknown author"), subtitle: text(entry.created),
      cells: Object.fromEntries(list(entry.items).map((change, index) => [`${text(change.field, "Change")} (${index + 1})`, `${text(change.fromString, "Empty")} → ${text(change.toString, "Empty")}`])),
    }));
    result.title = `Activity · ${target}`;
    result.description = "Status, assignment, and field changes recorded by Jira.";
    return result;
  }
  if (action === "worklogs") {
    const raw = record(await page(`${base}/issue/${target}/worklog`));
    const entries = list(raw.worklogs);
    result.next = nextOffset(raw, entries.length, offsetOf(cursor)); result.total = number(raw.total);
    result.rows = entries.map((entry) => ({
      id: text(entry.id), title: text(record(entry.author).displayName, "Unknown author"), subtitle: text(entry.started),
      cells: { Hours: ((number(entry.timeSpentSeconds) ?? 0) / 3600).toFixed(2), Note: plainText(entry.comment, 4000), Updated: text(entry.updated) },
    }));
    result.title = `Worklogs · ${target}`;
    result.description = "Time entries visible to your Jira account.";
    return result;
  }

  // Resolve instance-specific custom field IDs rather than assuming customfield_10016.
  let pointField = "";
  let epicField = "";
  try {
    const fields = list(await get(`${base}/field`));
    pointField = text(fields.find((field) => /story.?points/i.test(text(record(field.schema).custom)) || /^(story points|story point estimate)$/i.test(text(field.name)))?.id);
    epicField = text(fields.find((field) => text(record(field.schema).custom).endsWith(":gh-epic-link"))?.id);
  } catch {
    result.notices.push("Custom field metadata is unavailable. Story points and legacy epic links may be missing.");
  }
  const requestedFields = [FIELDS, "status", pointField, epicField].filter(Boolean).join(",");
  const map = (raw: Raw): WorkItem => {
    const fields = record(raw.fields);
    const item = mapIssue(raw as Parameters<typeof mapIssue>[0], new Set());
    return { ...item, statusId: text(record(fields.status).id), storyPoints: pointField ? number(fields[pointField]) : null,
      parentKey: item.parentKey ?? (epicField ? text(fields[epicField]) || null : null) };
  };
  let response: Raw;
  let cloudToken = false;
  if (["board", "backlog", "sprint"].includes(action)) {
    const params = new URLSearchParams({ maxResults: "50", fields: requestedFields });
    if(query.jql)params.set("jql",query.jql);
    // Cloud's enhanced Agile endpoints use nextPageToken; Data Center uses startAt.
    if (product === "cloud") { if (cursor) params.set("nextPageToken", cursor); cloudToken = true; }
    else params.set("startAt", String(offsetOf(cursor)));
    const issueBase = product === "cloud" ? "/rest/software/1.0" : agile;
    const path = action === "sprint" ? `${issueBase}/sprint/${target}/issue`
      : `${issueBase}/board/${target}/${action === "backlog" ? "backlog" : "issue"}`;
    response = record(await get(`${path}?${params}`));
    if (action === "board") {
      try {
        const config = record(await get(`${agile}/board/${target}/configuration`));
        result.columns = list(record(config.columnConfig).columns).map((column) => ({ name: text(column.name), statusIds: list(column.statuses).map((status) => text(status.id)) }));
      } catch { result.notices.push("Board configuration is unavailable. Issues are grouped by status instead."); }
    }
    if (action === "sprint") {
      try {
        const sprint = record(await get(`${agile}/sprint/${target}`));
        result.title = text(sprint.name, "Sprint");
        result.description = [text(sprint.goal), text(sprint.state), text(sprint.startDate), text(sprint.endDate)].filter(Boolean).join(" · ");
      } catch { result.notices.push("Sprint metadata could not be loaded."); }
    }
  } else {
    const jql = action === "project" ? `project = "${target}" ORDER BY updated DESC`
      : action === "epics" ? 'issuetype = Epic ORDER BY updated DESC'
      : action === "children" ? `parent = "${target}"${epicField ? ` OR cf[${epicField.replace("customfield_", "")}] = "${target}"` : ""} ORDER BY updated DESC`
      : query.jql || (action === "time" ? "timespent > 0 ORDER BY updated DESC" : action === "reports" ? "updated >= -90d ORDER BY updated DESC" : "ORDER BY updated DESC");
    const params = new URLSearchParams({ jql, maxResults: "50", fields: requestedFields });
    if (product === "cloud") { if (cursor) params.set("nextPageToken", cursor); cloudToken = true; }
    else params.set("startAt", String(offsetOf(cursor)));
    response = record(await get(`${base}/search${product === "cloud" ? "/jql" : ""}?${params}`));
  }
  const rawIssues = list(response.issues);
  result.issues = rawIssues.map(map);
  result.next = cloudToken ? (response.isLast === true ? null : text(response.nextPageToken) || null) : nextOffset(response, rawIssues.length, offsetOf(cursor));
  if (result.next === cursor) { result.next = null; result.notices.push("Jira repeated the page cursor. Pagination was stopped to avoid repeating results."); }
  result.total = number(response.total);
  result.description ||= "Results reflect your Jira permissions. Use Next page to explore additional issues.";
  if (action === "epics") result.rows = result.issues.map((issue) => ({
    id: issue.key, title: issue.summary, subtitle: issue.key, cells: { Status: issue.status, Owner: issue.assignee, "Story points": issue.storyPoints ?? null }, action: "children", target: issue.key,
  }));
  if (action === "epics" && result.issues.length) {
    // Walk the real hierarchy around this page of epics: ancestors above, children and sub-tasks below.
    // Each level is bounded so one page never fans out into hundreds of requests.
    const search = async (jql: string, limit: number) => {
      const found: WorkItem[] = [];
      let token = "", start = 0;
      while (found.length < limit) {
        const params = new URLSearchParams({ jql, maxResults: String(Math.min(100, limit - found.length)), fields: requestedFields });
        if (product === "cloud") { if (token) params.set("nextPageToken", token); } else params.set("startAt", String(start));
        const raw = record(await get(`${base}/search${product === "cloud" ? "/jql" : ""}?${params}`));
        const batch = list(raw.issues).map(map);
        found.push(...batch);
        const next = product === "cloud" ? (raw.isLast === true ? "" : text(raw.nextPageToken)) : nextOffset(raw, batch.length, start) ?? "";
        start += batch.length;
        if (!batch.length || !next || next === token) break;
        token = next;
      }
      return found;
    };
    const keyList = (keys: string[]) => keys.filter((key) => /^[A-Z][A-Z0-9_]{0,30}-\d{1,12}$/.test(key)).map((key) => `"${key}"`).join(",");
    const nodes = new Map(result.issues.map((issue) => [issue.key, issue]));
    const epicKeys = keyList(result.issues.map((issue) => issue.key));
    const LIMIT = 300;
    try {
      const parents = [...new Set(result.issues.map((issue) => issue.parentKey).filter((key): key is string => !!key && !nodes.has(key)))];
      if (parents.length) for (const issue of await search(`key in (${keyList(parents)})`, 50)) nodes.set(issue.key, issue);
      const children = await search(`parent in (${epicKeys})${epicField ? ` OR cf[${epicField.replace("customfield_", "")}] in (${epicKeys})` : ""} ORDER BY Rank ASC`, LIMIT);
      for (const issue of children) nodes.set(issue.key, issue);
      const childKeys = children.filter((issue) => !/epic/i.test(issue.type)).map((issue) => issue.key);
      let subtasks = 0;
      for (let index = 0; index < childKeys.length && subtasks < LIMIT; index += 100) {
        const batch = await search(`parent in (${keyList(childKeys.slice(index, index + 100))})`, LIMIT - subtasks);
        subtasks += batch.length;
        for (const issue of batch) nodes.set(issue.key, issue);
      }
      result.tree = [...nodes.values()];
      result.notices.push(`Hierarchy covers the ${result.issues.length} epics on this page, their parents, up to ${LIMIT} children and up to ${LIMIT} sub-tasks (${children.length} children and ${subtasks} sub-tasks loaded).`);
    } catch {
      result.notices.push("The hierarchy below these epics could not be loaded. Open an epic to see its children.");
    }
  }
  if (action === "reports") {
    const report = issueReport(result.issues);
    result.rows = report.groups.map(([name, group]) => ({ id: name, title: name, cells: { Open: group.open, Overdue: group.overdue, Completed: group.done, "Hours logged": group.hours.toFixed(1) } }));
    result.rows.push(...report.days.map(([day, counts]) => ({ id: day, title: day, subtitle: "Daily trend · loaded issues", cells: { Created: counts.created, Resolved: counts.resolved } })));
    result.notices.push("Reports cover this result page only. Daily counts are created/resolved dates, not historical backlog snapshots.");
    // Bound fan-out. Missing/partial histories never produce a made-up cycle time.
    const historySample = result.issues.slice(0, 5);
    const completed = historySample.filter((issue) => issue.resolved);
    const overdueSamples: { day: string; overdue: boolean }[][] = [];
    let categories: Record<string, string> = {};
    const cycles: number[] = [];
    let skipped = 0;
    if (historySample.length) {
      let inProgress: string[] = [];
      try {
        const statuses = list(await get(`${base}/status`));
        categories = Object.fromEntries(statuses.map((status) => [text(status.name), text(record(status.statusCategory).key)]));
        inProgress = statuses.filter((status) => text(record(status.statusCategory).key) === "indeterminate").map((status) => text(status.name));
      } catch { skipped = completed.length; }
      if (Object.keys(categories).length) {
        const samples = await Promise.all(historySample.map(async (issue) => {
          try {
            const raw = product === "cloud" ? record(await get(`${base}/issue/${issue.key}/changelog?maxResults=100`))
              : record(record(await get(`${base}/issue/${issue.key}?fields=summary&expand=changelog`)).changelog);
            const entries = list(product === "cloud" ? raw.values : raw.histories);
            const total = number(raw.total);
            if (raw.isLast === false || (total !== null ? total > entries.length : raw.isLast !== true)) return null;
            const history = entries as unknown as HistoryEntry[];
            const overdue = historicalOverdue(issue, history, categories);
            if (overdue) overdueSamples.push(overdue);
            return issue.resolved ? cycleDays(issue, history, inProgress) : null;
          } catch { return null; }
        }));
        for (let index = 0; index < samples.length; index++) { const cycle = samples[index]; if (cycle !== null) cycles.push(cycle); else if (historySample[index].resolved) skipped++; }
      } else skipped = completed.length;
    }
    for (const row of result.rows) {
      if (row.subtitle === "Daily trend · loaded issues") row.cells["Overdue · history sample"] = overdueSamples.length ? overdueSamples.reduce((sum, entries) => sum + (entries.find((entry) => entry.day === row.id)?.overdue ? 1 : 0), 0) : null;
    }
    result.notices.push(`Historical overdue trend uses ${overdueSamples.length} of ${historySample.length} sampled issues with complete, interpretable history. It reconstructs status and due-date changes at UTC day end (today uses now). Unknown historical statuses or dates are excluded.`);
    result.metrics = [
      { label: "Issues on this page", value: result.issues.length },
      { label: "Open on this page", value: result.issues.filter((issue) => issue.statusCategory !== "done").length },
      { label: "Average cycle days", value: cycles.length ? (cycles.reduce((a, b) => a + b, 0) / cycles.length).toFixed(1) : "Unavailable" },
      { label: "Cycle sample", value: `${cycles.length} of ${completed.length} checked` },
    ];
    result.notices.push(`Cycle time: first recorded move to a currently configured in-progress status through resolution, including reopenings. Up to 5 issues on the page sampled; ${skipped} excluded for missing or incomplete history. This is a sample, not a team-wide benchmark.`);
  }
  if (["project", "sprint", "children"].includes(action)) {
    const done = result.issues.filter((issue) => issue.statusCategory === "done").length;
    const points = result.issues.filter((issue) => issue.storyPoints != null);
    const statusCounts = new Map<string, number>();
    result.issues.forEach((issue) => statusCounts.set(issue.status, (statusCounts.get(issue.status) ?? 0) + 1));
    result.metrics = [
      { label: "Loaded issues", value: result.issues.length }, { label: "Completed", value: done },
      { label: "Completion · loaded issues", value: result.issues.length ? `${Math.round(done / result.issues.length * 100)}%` : "—" },
      { label: "Story points · loaded issues", value: points.length ? points.reduce((sum, issue) => sum + (issue.storyPoints ?? 0), 0) : "Not available" },
      ...[...statusCounts].map(([label, value]) => ({ label, value })),
    ];
    result.notices.push("Progress and status counts cover this page. Use Next page to inspect additional issues; page totals are not combined.");
  }
  return result;
}
