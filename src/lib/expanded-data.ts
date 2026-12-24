import type { WorkItem } from "./types";
import type { SyncStore, SyncState } from "./sync-store";
import type { JiraRead } from "./jira-workspace";
import { record } from "./jira-workspace.ts";
import { JiraRequestError, plainText } from "./jira.ts";

export type FieldDefinition = { id: string; name: string; custom?: boolean; schema?: Record<string, unknown> };
export type StoredIssueFields = { fields: Record<string, unknown>; fetchedAt: string; requestedAll: boolean };
export type ConfigurationCapture = { available: boolean; data: unknown; error: string; status: number; at: string };
type Job = { kind: string; key: string; path: string; paged?: boolean };
const objects = (value: unknown) => Array.isArray(value) ? value.map(record) : [];
export function fullIssue(item: WorkItem, fields: Record<string, unknown>): WorkItem {
  return { ...item, description: plainText(fields.description, Infinity), descriptionComplete: Object.hasOwn(fields, "description") };
}
export async function readCollection(get: JiraRead, path: string, key = "values") {
  const all: Record<string, unknown>[] = [];
  let start = 0;
  while (true) {
    const url = new URL(path, "https://jira.invalid");
    url.searchParams.set("maxResults", "100"); url.searchParams.set("startAt", String(start));
    const response = await get(url.pathname + url.search);
    if (Array.isArray(response)) return objects(response);
    const raw = record(response), batch = objects(raw[key]);
    if (typeof raw.startAt === "number" && raw.startAt !== start) throw new Error("Configuration pagination returned an unexpected offset.");
    all.push(...batch); start += batch.length;
    if (raw.isLast === true || (typeof raw.total === "number" && start >= raw.total)) return all;
    if (!batch.length) {
      if (raw.total === 0) return all;
      throw new Error("Configuration pagination ended without completion metadata.");
    }
    if (typeof raw.total !== "number" && raw.isLast !== false) throw new Error("Configuration pagination has no completion metadata.");
  }
}
async function capture(read: () => Promise<unknown>): Promise<ConfigurationCapture> {
  try { return { available: true, data: await read(), status: 200, error: "", at: new Date().toISOString() }; }
  catch (cause) {
    if (!(cause instanceof JiraRequestError) || ![400, 403, 404].includes(cause.status)) throw cause;
    return { available: false, data: null, status: cause.status, error: cause.status === 403 ? "Permission denied." : "Unavailable on this Jira instance.", at: new Date().toISOString() };
  }
}
export async function configurationStep(store: SyncStore, state: SyncState, get: JiraRead, product: "cloud" | "server"): Promise<() => void> {
  const base = "/rest/api/" + (product === "cloud" ? "3" : "2");
  const manifest = store.get<{ jobs: Job[]; index: number }>(state.scope, state.generation, "configuration", "progress");
  if (!manifest) {
    const [projects, boards] = await Promise.all([
      capture(() => readCollection(get, product === "cloud" ? base + "/project/search" : base + "/project")),
      capture(() => readCollection(get, "/rest/agile/1.0/board")),
    ]);
    const jobs: Job[] = [];
    for (const project of objects(projects.data)) {
      const key = String(project.key ?? "");
      if (!/^[A-Z][A-Z0-9_]{0,30}$/.test(key)) continue;
      jobs.push({ kind: "project-detail", key, path: base + "/project/" + key + "?expand=description,lead,url,projectKeys,issueTypes" },
        { kind: "project-releases", key, path: base + "/project/" + key + (product === "cloud" ? "/version" : "/versions"), paged: true },
        { kind: "project-components", key, path: base + "/project/" + key + (product === "cloud" ? "/component" : "/components"), paged: true });
    }
    for (const board of objects(boards.data)) {
      const key = String(board.id ?? "");
      if (!/^\d+$/.test(key)) continue;
      jobs.push({ kind: "board-detail", key, path: "/rest/agile/1.0/board/" + key },
        { kind: "board-configuration", key, path: "/rest/agile/1.0/board/" + key + "/configuration" },
        { kind: "board-quickfilters", key, path: "/rest/agile/1.0/board/" + key + "/quickfilter", paged: true });
      if (board.type === "scrum") jobs.push({ kind: "board-sprints", key, path: "/rest/agile/1.0/board/" + key + "/sprint", paged: true });
    }
    return () => {
      store.put(state.scope, state.generation, "configuration", "projects", projects);
      store.put(state.scope, state.generation, "configuration", "boards", boards);
      store.put(state.scope, state.generation, "configuration", "progress", { jobs, index: 0 });
    };
  }
  const job = manifest.jobs[manifest.index];
  if (!job) return () => { store.publish(state); };
  const result = await capture(() => job.paged ? readCollection(get, job.path) : get(job.path));
  const filter = record(record(result.data).filter).id;
  if (job.kind === "board-configuration" && /^\d+$/.test(String(filter ?? ""))) {
    const filterJob = { kind: "board-filter", key: job.key, path: base + "/filter/" + filter };
    if (!manifest.jobs.some((item) => item.kind === filterJob.kind && item.key === filterJob.key)) manifest.jobs.push(filterJob);
  }
  return () => {
    store.put(state.scope, state.generation, job.kind, job.key, result);
    store.put(state.scope, state.generation, "configuration", "progress", { ...manifest, index: manifest.index + 1 });
  };
}
