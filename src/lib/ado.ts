import type { StatusCategory, WorkItem } from "./types";
import type { ExplorerRow } from "./workspace-model.ts";

// Azure DevOps (cloud, dev.azure.com) read-only client.
// Every request goes to dev.azure.com or app.vssps.visualstudio.com with the user's PAT.
// The PAT never leaves the server; callers receive mapped WorkItems only.

export class AdoError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.name = "AdoError"; this.status = status; }
}

export type AdoTransport = (url: string, init?: { method?: "GET" | "POST"; body?: unknown }) => Promise<unknown>;
type Raw = Record<string, unknown>;
const API = "api-version=7.1";
const ORG = /^[A-Za-z0-9][A-Za-z0-9._-]{0,49}$/;
const record = (value: unknown): Raw => value && typeof value === "object" && !Array.isArray(value) ? value as Raw : {};
const list = (value: unknown): Raw[] => Array.isArray(value) ? value.map(record) : [];
const text = (value: unknown, fallback = ""): string => typeof value === "string" ? value : typeof value === "number" ? String(value) : fallback;
const num = (value: unknown): number | null => typeof value === "number" && Number.isFinite(value) ? value : null;

export function assertOrg(org: string) {
  if (!ORG.test(org)) throw new AdoError(400, "That Azure DevOps organization name is not valid.");
  return org;
}
const orgUrl = (org: string) => `https://dev.azure.com/${encodeURIComponent(assertOrg(org))}`;
const part = (value: string) => {
  if (!value || value.length > 256) throw new AdoError(400, "Choose a valid project, team or sprint.");
  return encodeURIComponent(value);
};

/** The transport for one organization: an extra token that covers it, else the main token. */
export function transportFor(key: { token: string; extra?: { token: string; orgs: string[] }[] }, org: string): AdoTransport {
  return adoTransport(key.extra?.find((entry) => entry.orgs.includes(org))?.token ?? key.token);
}

export function adoTransport(token: string): AdoTransport {
  // Microsoft sign-in tokens arrive as "Bearer …"; personal access tokens use Basic auth.
  const authorization = token.startsWith("Bearer ") ? token : "Basic " + Buffer.from(":" + token).toString("base64");
  return async (url, init) => {
    const target = new URL(url);
    const method = init?.method ?? "GET";
    const readQuery = /^\/[^/]+(?:\/[^/]+)?\/_apis\/wit\/(wiql|workitemsbatch)$/i.test(target.pathname);
    if (method !== "GET" && !(method === "POST" && readQuery)) throw new AdoError(405, "Folio is read-only. Azure DevOps modifications are disabled.");
    if (target.protocol !== "https:" || target.username || target.password) throw new AdoError(400, "Blocked request to an unexpected host.");
    const host = target.host;
    if (host !== "dev.azure.com" && host !== "app.vssps.visualstudio.com") throw new AdoError(400, "Blocked request to an unexpected host.");
    let response: Response | undefined;
    // Corporate networks and VPNs drop the odd connection; one quiet retry hides those blips.
    for (let attempt = 0; attempt < 2 && !response; attempt++) {
      try {
        response = await fetch(url, {
        method: init?.method ?? "GET",
        headers: { Authorization: authorization, Accept: "application/json", ...(init?.body ? { "Content-Type": "application/json" } : {}) },
        body: init?.body ? JSON.stringify(init.body) : undefined,
        redirect: "manual",
        signal: AbortSignal.timeout(25_000),
        cache: "no-store",
      });
      } catch (error) {
        const cause = (error as { cause?: { code?: string } })?.cause?.code ?? (error as Error)?.name ?? "unknown";
        console.warn(`[folio] Azure DevOps request failed (${cause}) for ${host}${attempt ? "" : ", retrying"}`);
        if (attempt) throw new AdoError(502, `Could not reach Azure DevOps (${cause}). Check your network or VPN and try again.`);
        await new Promise((resolve) => setTimeout(resolve, 600));
      }
    }
    if (!response) throw new AdoError(502, "Could not reach Azure DevOps.");
    // An invalid or expired PAT gets a 203 sign-in page or a redirect instead of JSON.
    if (response.status === 203 || (response.status >= 300 && response.status < 400)) throw new AdoError(401, "Azure DevOps rejected the token. It may be expired, revoked, or missing the Work Items (Read) scope.");
    if (response.status === 401) throw new AdoError(401, "Azure DevOps rejected the token. It may be expired or revoked.");
    if (response.status === 403) throw new AdoError(403, "This token cannot read that organization or project. Check the token's organization and scopes.");
    if (response.status === 404) throw new AdoError(404, "Azure DevOps could not find that organization, project, team or sprint.");
    if (response.status === 429) throw new AdoError(429, "Azure DevOps is rate limiting requests. Wait a moment and try again.");
    if (!response.ok) {
      const detail = await response.json().then((body) => typeof body?.message === "string" ? body.message.replace(/\s+/g, " ").slice(0, 200) : "", () => "");
      throw new AdoError(502, /cross-project|filterProjectId/i.test(detail) ? "Azure DevOps requires a cross-project filterProjectId fallback." : `Azure DevOps returned an error (${response.status}).`);
    }
    const type = response.headers.get("content-type") ?? "";
    if (!type.includes("json")) throw new AdoError(401, "Azure DevOps answered with a sign-in page. The token is not valid for this organization.");
    const body = await response.json();
    const continuation = response.headers.get("x-ms-continuationtoken");
    return continuation && body && typeof body === "object" && !Array.isArray(body) ? { ...body, _folioContinuationToken: continuation } : body;
  };
}

/** Short, unique, Jira-like prefixes per organization so keys stay readable: VI-123, IDS-45. */
export function orgTags(orgs: string[]) {
  const tags = new Map<string, string>();
  const used = new Set<string>();
  for (const org of [...orgs].sort()) {
    const words = org.split(/[^A-Za-z0-9]+/).filter(Boolean);
    let tag = (words.length > 1 ? words.map((word) => word[0]).join("") : org.slice(0, 3)).toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (!/^[A-Z]/.test(tag)) tag = "A" + tag;
    let candidate = tag, n = 2;
    while (used.has(candidate)) candidate = tag + n++;
    used.add(candidate);
    tags.set(org, candidate);
  }
  return tags;
}

// ── Identity and discovery ────────────────────────────────────────────────

export async function verifyToken(get: AdoTransport) {
  const profile = record(await get(`https://app.vssps.visualstudio.com/_apis/profile/profiles/me?${API}`));
  const user = text(profile.displayName, text(profile.emailAddress, "Azure DevOps user"));
  let orgs: string[] = [];
  try {
    const accounts = record(await get(`https://app.vssps.visualstudio.com/_apis/accounts?memberId=${encodeURIComponent(text(profile.id))}&${API}`));
    orgs = list(accounts.value).map((account) => text(account.accountName)).filter((name) => ORG.test(name)).sort((a, b) => a.localeCompare(b));
  } catch {
    // Tokens scoped to a single organization cannot list organizations; the user names them instead.
  }
  return { user, orgs };
}

export async function checkOrg(get: AdoTransport, org: string) {
  await get(`${orgUrl(org)}/_apis/projects?$top=1&${API}`);
}

export async function listProjects(get: AdoTransport, org: string) {
  const projects: { id: string; name: string; description: string; updated: string }[] = [];
  let cursor = ""; const seen = new Set<string>();
  do {
    const raw = record(await get(`${orgUrl(org)}/_apis/projects?$top=300&${API}${cursor ? "&continuationToken=" + encodeURIComponent(cursor) : ""}`));
    if (!Array.isArray(raw.value)) throw new AdoError(502, "Project list did not return a valid page.");
    projects.push(...list(raw.value).map(project => ({ id: text(project.id), name: text(project.name), description: text(project.description), updated: text(project.lastUpdateTime) })));
    cursor = text(raw._folioContinuationToken);
    if (cursor && seen.has(cursor)) throw new AdoError(502, "Project list repeated a page cursor.");
    if (cursor) seen.add(cursor);
  } while (cursor);
  return projects.sort((a,b) => a.name.localeCompare(b.name));
}

export async function listTeams(get: AdoTransport, org: string, project: string) {
  const raw = record(await get(`${orgUrl(org)}/_apis/projects/${part(project)}/teams?$top=300&${API}`));
  return list(raw.value).map((team) => ({ id: text(team.id), name: text(team.name), description: text(team.description) })).sort((a, b) => a.name.localeCompare(b.name));
}

export type Iteration = { id: string; name: string; path: string; start: string | null; finish: string | null; timeFrame: string };
export async function listIterations(get: AdoTransport, org: string, project: string, team: string): Promise<Iteration[]> {
  const raw = record(await get(`${orgUrl(org)}/${part(project)}/${part(team)}/_apis/work/teamsettings/iterations?${API}`));
  return list(raw.value).map((iteration) => {
    const attributes = record(iteration.attributes);
    return { id: text(iteration.id), name: text(iteration.name), path: text(iteration.path), start: text(attributes.startDate) || null, finish: text(attributes.finishDate) || null, timeFrame: text(attributes.timeFrame, "future") };
  }).sort((a, b) => (a.start ?? "9999").localeCompare(b.start ?? "9999"));
}

// ── Work items ────────────────────────────────────────────────────────────

const categoryCache = new Map<string, { at: number; map: Map<string, StatusCategory> }>();
const CATEGORY: Record<string, StatusCategory> = { Proposed: "new", InProgress: "indeterminate", Resolved: "indeterminate", Completed: "done", Removed: "done" };

export async function stateCategories(get: AdoTransport, org: string, project: string) {
  const key = org + "/" + project;
  const hit = categoryCache.get(key);
  if (hit && Date.now() - hit.at < 10 * 60_000) return hit.map;
  const map = new Map<string, StatusCategory>();
  try {
    const raw = record(await get(`${orgUrl(org)}/${part(project)}/_apis/wit/workitemtypes?${API}`));
    for (const type of list(raw.value)) for (const state of list(type.states)) {
      const category = CATEGORY[text(state.category)];
      if (category) map.set(text(type.name) + "|" + text(state.name), category);
    }
  } catch { /* fall back to state-name heuristics */ }
  categoryCache.set(key, { at: Date.now(), map });
  return map;
}

function guessCategory(state: string): StatusCategory {
  if (/^(done|closed|completed|removed|cut|resolved)$/i.test(state)) return "done";
  if (/^(new|to ?do|proposed|approved|design|backlog|open)$/i.test(state)) return "new";
  return "indeterminate";
}

const PRIORITY: Record<number, string> = { 1: "Highest", 2: "High", 3: "Medium", 4: "Low" };
const person = (value: unknown) => text(record(value).displayName) || null;
const hours = (value: unknown) => { const n = num(value); return n == null ? null : Math.round(n * 3600); };
const day = (value: unknown) => { const v = text(value); return /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null; };
function plain(html: string) {
  return html.replace(/<br\s*\/?>|<\/(p|div|li|h\d)>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&#39;/g, "'").replace(/\n{3,}/g, "\n\n").trim();
}

export function mapWorkItem(raw: Raw, org: string, tag: string, categories: Map<string, StatusCategory>): WorkItem {
  const fields = record(raw.fields);
  const id = num(raw.id) ?? Number(text(fields["System.Id"]));
  const type = text(fields["System.WorkItemType"], "Work item");
  const state = text(fields["System.State"], "Unknown");
  const project = text(fields["System.TeamProject"]);
  const statusCategory = categories.get(type + "|" + state) ?? guessCategory(state);
  const tags = text(fields["System.Tags"]).split(";").map((tag) => tag.trim()).filter(Boolean);
  if (text(fields["Microsoft.VSTS.CMMI.Blocked"]) === "Yes" || /impediment/i.test(type)) tags.push("Blocked");
  const parent = num(fields["System.Parent"]);
  const closed = text(fields["Microsoft.VSTS.Common.ClosedDate"]) || null;
  const description=plain(text(fields["System.Description"]));
  return {
    id: org + "/" + id, key: `${tag}-${id}`, summary: text(fields["System.Title"], "(untitled)"), status: state, statusCategory,
    priority: PRIORITY[num(fields["Microsoft.VSTS.Common.Priority"]) ?? 0] ?? "None", type, projectKey: project, projectName: project,
    assignee: person(fields["System.AssignedTo"]), reporter: person(fields["System.CreatedBy"]), labels: tags,
    created: text(fields["System.CreatedDate"]), updated: text(fields["System.ChangedDate"]),
    due: day(fields["Microsoft.VSTS.Scheduling.DueDate"]) ?? day(fields["Microsoft.VSTS.Scheduling.TargetDate"]),
    resolved: statusCategory === "done" ? closed : null,
    inSprint: false, parentKey: parent ? `${tag}-${parent}` : null, description: description.slice(0,6000),descriptionComplete:description.length<=6000,
    components: [], versions: [], resolution: statusCategory === "done" ? state : null,
    estimateSeconds: hours(fields["Microsoft.VSTS.Scheduling.OriginalEstimate"]), remainingSeconds: hours(fields["Microsoft.VSTS.Scheduling.RemainingWork"]),
    spentSeconds: hours(fields["Microsoft.VSTS.Scheduling.CompletedWork"]),
    storyPoints: num(fields["Microsoft.VSTS.Scheduling.StoryPoints"]) ?? num(fields["Microsoft.VSTS.Scheduling.Effort"]) ?? num(fields["Microsoft.VSTS.Scheduling.Size"]),
    statusId: text(fields["System.BoardColumn"]) || state, source: "ado",
    ado: { org, project, id, url: `${orgUrl(org)}/${encodeURIComponent(project)}/_workitems/edit/${id}`, iteration: text(fields["System.IterationPath"]), area: text(fields["System.AreaPath"]) },
  };
}

/** Fetch full work items by id (200 per request), across any projects in the organization. */
export async function fetchItems(get: AdoTransport, org: string, tag: string, ids: number[], asOf?: string): Promise<WorkItem[]> {
  const unique = [...new Set(ids.filter((id) => Number.isInteger(id) && id > 0))];
  const raws: Raw[] = [];
  for (let index = 0; index < unique.length; index += 200) {
    const batch = record(await get(`${orgUrl(org)}/_apis/wit/workitemsbatch?${API}`, { method: "POST", body: { ids: unique.slice(index, index + 200), errorPolicy: "omit", ...(asOf ? { asOf } : {}) } }));
    raws.push(...list(batch.value).filter((item) => num(item.id) != null));
  }
  const projects = [...new Set(raws.map((item) => text(record(item.fields)["System.TeamProject"])).filter(Boolean))].slice(0, 12);
  const categories = new Map<string, StatusCategory>();
  for (const project of projects) for (const [key, value] of await stateCategories(get, org, project)) categories.set(key, value);
  return raws.map((raw) => mapWorkItem(raw, org, tag, categories));
}

async function wiql(get: AdoTransport, org: string, project: string | null, query: string, top: number) {
  const scope = project ? `${orgUrl(org)}/${part(project)}` : orgUrl(org);
  const raw = record(await get(`${scope}/_apis/wit/wiql?$top=${top}&${API}`, { method: "POST", body: { query } }));
  return list(raw.workItems).map((item) => num(item.id)).filter((id): id is number => id != null);
}
const quote = (value: string) => "'" + value.replace(/'/g, "''") + "'";
const CLOSED_STATES = "('Closed','Done','Removed','Resolved','Completed','Cut')";

/** Everything assigned to the signed-in user in one organization: open work, plus anything finished in the last 14 days. */
export async function myItems(get: AdoTransport, org: string, tag: string,includeClosed=false) {
  const where = `[System.AssignedTo] = @Me AND [System.State] <> 'Removed' AND ${includeClosed?`([System.State] NOT IN ${CLOSED_STATES} OR [System.ChangedDate] >= @Today - 14)`:`[System.State] NOT IN ${CLOSED_STATES}`}`;
  let ids: number[];
  try {
    ids = await wiql(get, org, null, `SELECT [System.Id] FROM WorkItems WHERE ${where} ORDER BY [System.ChangedDate] DESC`, 400);
  } catch (error) {
    // Some organizations forbid cross-project queries; ask each project instead.
    if (!(error instanceof AdoError) || !/cross-project|filterProjectId/i.test(error.message)) throw error;
    const projects = (await listProjects(get, org)).slice(0, 40);
    const perProject = await Promise.allSettled(projects.map((project) => wiql(get, org, project.name, `SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project AND ${where} ORDER BY [System.ChangedDate] DESC`, 200)));
    ids = [...new Set(perProject.flatMap((result) => result.status === "fulfilled" ? result.value : []))].slice(0, 400);
  }
  return fetchItems(get, org, tag, ids);
}

async function teamAreaFilter(get: AdoTransport, org: string, project: string, team: string) {
  try {
    const raw = record(await get(`${orgUrl(org)}/${part(project)}/${part(team)}/_apis/work/teamsettings/teamfieldvalues?${API}`));
    const field = text(record(raw.field).referenceName, "System.AreaPath");
    if (field !== "System.AreaPath") return "";
    const clauses = list(raw.values).map((value) => `[System.AreaPath] ${value.includeChildren === true ? "UNDER" : "="} ${quote(text(value.value))}`);
    return clauses.length ? ` AND (${clauses.join(" OR ")})` : "";
  } catch { return ""; }
}

/** The project's (or team's) work, with every missing ancestor loaded, for a real Epic → Feature → Story → Task tree. */
export async function hierarchyItems(get: AdoTransport, org: string, tag: string, project: string, team: string, includeClosed: boolean) {
  const area = team ? await teamAreaFilter(get, org, project, team) : "";
  const closed = includeClosed ? "" : ` AND ([System.State] NOT IN ${CLOSED_STATES} OR [System.ChangedDate] >= @Today - 30)`;
  const ids = await wiql(get, org, project, `SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project AND [System.State] <> 'Removed'${area}${closed} ORDER BY [System.ChangedDate] DESC`, 800);
  const items = await fetchItems(get, org, tag, ids);
  // Walk up: parents outside the query (other areas, closed) are still needed to place children.
  for (let round = 0; round < 3; round++) {
    const have = new Set(items.map((item) => item.ado!.id));
    const missing = [...new Set(items.map((item) => Number(item.parentKey?.split("-").pop())).filter((id) => id && !have.has(id)))];
    if (!missing.length) break;
    const found = await fetchItems(get, org, tag, missing.slice(0, 200));
    if (!found.length) break;
    items.push(...found);
  }
  return { items: [...new Map(items.map((item) => [item.key, item])).values()], truncated: ids.length >= 800 };
}

export type Capacity = { name: string; perDay: number; daysOff: number };
export type SprintView = {
  iteration: Iteration; items: WorkItem[]; workingDays: string[]; teamDaysOff: { start: string; end: string }[];
  capacity: Capacity[] | null; previous: { name: string; stillOpen: WorkItem[] } | null;
};

function countDaysOff(ranges: Raw[], start: string | null, finish: string | null) {
  if (!start || !finish) return 0;
  let total = 0;
  for (const range of ranges) {
    const from = Math.max(Date.parse(text(range.start)), Date.parse(start)), to = Math.min(Date.parse(text(range.end)), Date.parse(finish));
    if (Number.isFinite(from) && Number.isFinite(to) && to >= from) total += Math.round((to - from) / 86_400_000) + 1;
  }
  return total;
}

async function iterationItemIds(get: AdoTransport, org: string, project: string, team: string, iterationId: string) {
  const raw = record(await get(`${orgUrl(org)}/${part(project)}/${part(team)}/_apis/work/teamsettings/iterations/${part(iterationId)}/workitems?${API}`));
  return list(raw.workItemRelations).map((relation) => num(record(relation.target).id)).filter((id): id is number => id != null);
}

export async function sprintView(get: AdoTransport, org: string, tag: string, project: string, team: string, iterationId: string): Promise<SprintView> {
  const iterations = await listIterations(get, org, project, team);
  const iteration = iterations.find((item) => item.id === iterationId);
  if (!iteration) throw new AdoError(404, "That sprint is not part of this team's settings.");
  const ids = await iterationItemIds(get, org, project, team, iterationId);
  const items = (await fetchItems(get, org, tag, ids)).map((item) => ({ ...item, inSprint: true }));

  let workingDays = ["monday", "tuesday", "wednesday", "thursday", "friday"];
  try { const settings = record(await get(`${orgUrl(org)}/${part(project)}/${part(team)}/_apis/work/teamsettings?${API}`)); const days = Array.isArray(settings.workingDays) ? settings.workingDays.map(String) : []; if (days.length) workingDays = days; } catch { /* default week */ }
  let teamDaysOff: { start: string; end: string }[] = [];
  try { const raw = record(await get(`${orgUrl(org)}/${part(project)}/${part(team)}/_apis/work/teamsettings/iterations/${part(iterationId)}/teamdaysoff?${API}`)); teamDaysOff = list(raw.daysOff).map((range) => ({ start: text(range.start), end: text(range.end) })); } catch { /* none */ }
  let capacity: Capacity[] | null = null;
  try {
    const raw = await get(`${orgUrl(org)}/${part(project)}/${part(team)}/_apis/work/teamsettings/iterations/${part(iterationId)}/capacities?${API}`);
    const members = Array.isArray(raw) ? list(raw) : list(record(raw).teamMembers ?? record(raw).value);
    capacity = members.map((member) => ({
      name: text(record(member.teamMember).displayName, "Team member"),
      perDay: list(member.activities).reduce((sum, activity) => sum + (num(activity.capacityPerDay) ?? 0), 0),
      daysOff: countDaysOff(list(member.daysOff), iteration.start, iteration.finish),
    })).filter((member) => member.perDay > 0 || member.daysOff > 0);
  } catch { capacity = null; }

  let previous: SprintView["previous"] = null;
  const earlier = iterations.filter((item) => item.finish && iteration.start && item.finish < iteration.start);
  const last = earlier.at(-1);
  if (last) {
    try {
      const lastItems = await fetchItems(get, org, tag, await iterationItemIds(get, org, project, team, last.id));
      previous = { name: last.name, stillOpen: lastItems.filter((item) => item.statusCategory !== "done" && item.ado?.iteration === last.path) };
    } catch { previous = null; }
  }
  return { iteration, items, workingDays, teamDaysOff, capacity, previous };
}

/** A dashboard reads one bounded sprint batch, without capacity or previous-sprint history. */
export async function sprintFocus(get:AdoTransport,org:string,tag:string,project:string,team:string,iterationId:string){
  const iterations=await listIterations(get,org,project,team);
  if(!iterations.some(item=>item.id===iterationId))throw new AdoError(404,"That sprint is not part of this team's settings.");
  const ids=[...new Set(await iterationItemIds(get,org,project,team,iterationId))];
  const returned=await fetchItems(get,org,tag,ids.slice(0,100));
  return {items:returned.filter(item=>item.statusCategory!=="done"),total:ids.length,collected:returned.length,complete:ids.length<=100&&returned.length===ids.length};
}

// ── History ───────────────────────────────────────────────────────────────

const FIELD_NAMES: Record<string, string> = {
  "System.State": "status", "System.AssignedTo": "assignee", "Microsoft.VSTS.Common.Priority": "priority",
  "Microsoft.VSTS.Scheduling.DueDate": "duedate", "Microsoft.VSTS.Scheduling.TargetDate": "duedate", "System.IterationPath": "Sprint",
  "System.Tags": "labels", "System.Title": "summary", "Microsoft.VSTS.Scheduling.StoryPoints": "story points", "Microsoft.VSTS.Scheduling.Effort": "story points",
  "Microsoft.VSTS.Scheduling.OriginalEstimate": "original estimate", "Microsoft.VSTS.Scheduling.RemainingWork": "remaining estimate",
  "System.Parent": "parent", "System.BoardColumn": "board column", "System.Reason": "reason", "System.AreaPath": "area", "Microsoft.VSTS.CMMI.Blocked": "blocked",
};
const show = (value: unknown) => { if (value == null || value === "") return "Empty"; const identity = record(value).displayName; if (typeof identity === "string") return identity; const v = text(value, JSON.stringify(value)); return /^\d{4}-\d{2}-\d{2}T/.test(v) ? v.slice(0, 10) : v.slice(0, 200); };

export async function itemHistory(get: AdoTransport, org: string, project: string, id: number): Promise<ExplorerRow[]> {
  if (!Number.isInteger(id) || id <= 0) throw new AdoError(400, "Choose a valid work item.");
  const raw = record(await get(`${orgUrl(org)}/${part(project)}/_apis/wit/workItems/${id}/updates?$top=200&${API}`));
  return list(raw.value).map((update) => {
    const fields = record(update.fields);
    const at = text(record(fields["System.ChangedDate"]).newValue) || text(update.revisedDate);
    let index = 0;
    const cells: Record<string, string> = {};
    for (const [field, change] of Object.entries(fields)) {
      const name = FIELD_NAMES[field];
      if (!name) continue;
      const { oldValue, newValue } = record(change);
      cells[`${name} (${++index})`] = `${show(oldValue)} → ${show(newValue)}`;
    }
    return { id: text(update.id), title: text(record(update.revisedBy).displayName, "Unknown"), subtitle: at, cells };
  }).filter((row) => Object.keys(row.cells).length > 0);
}
