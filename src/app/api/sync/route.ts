import { liveVisitor, requireSameOrigin, privateJson, actionError } from "@/lib/request-context";
import { SyncStore, syncScope, type ResourceKind, type ResourceState } from "@/lib/sync-store";
import type { FieldDefinition, StoredIssueFields } from "@/lib/expanded-data";
import type { WorkItem } from "@/lib/types";
import { JiraRequestError } from "@/lib/jira";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  let store: SyncStore | null = null;
  try {
    const { account, auth } = await liveVisitor();
    const scope = syncScope(account.id, auth); store = new SyncStore();
    const state = store.state(scope);
    const params = new URL(request.url).searchParams;
    if (params.get("mode") === "status") return privateJson({ state, workerAlive: store.workerAlive() });
    if (params.get("mode") === "issue") {
      const key = params.get("key") ?? "";
      if (!/^[A-Z][A-Z0-9_]{0,30}-\d{1,12}$/.test(key)) throw new JiraRequestError(400, "Invalid issue key.");
      const stored = state?.published ? store.get<StoredIssueFields>(scope, state.published, "issue-fields", key) : null;
      if (!stored) return privateJson({ error: "Expanded fields are not synced for this issue yet. Run a full sync." }, 404);
      return privateJson({ ...stored, issue: store.get<WorkItem>(scope, state!.published, "issue", key), definitions: store.get<FieldDefinition[]>(scope, state!.published, "audit-metadata", "fields") ?? [] });
    }
    if (params.get("mode") === "configuration") {
      const kinds = ["project-detail", "project-releases", "project-components", "board-detail", "board-configuration", "board-quickfilters", "board-sprints", "board-filter"];
      const records = state?.published ? store.db.prepare("SELECT kind,key,body FROM objects WHERE scope=? AND generation=? AND kind IN (" + kinds.map(() => "?").join(",") + ") ORDER BY kind,key").all(scope, state.published, ...kinds) : [];
      return privateJson({ at: state?.completedAt, catalogs: state?.published ? { projects: store.get(scope, state.published, "configuration", "projects"), boards: store.get(scope, state.published, "configuration", "boards") } : null,
        records: records.map((row) => ({ kind: row.kind, key: row.key, ...JSON.parse(String(row.body)) as Record<string, unknown> })) });
    }
    const kind = params.get("resource");
    if (kind) {
      if (!["history", "worklogs", "comments"].includes(kind)) throw new JiraRequestError(400, "Unknown synced resource.");
      const key = params.get("key") ?? "";
      if (!/^[A-Z][A-Z0-9_]{0,30}-\d{1,12}$/.test(key)) throw new JiraRequestError(400, "Invalid issue key.");
      const page = Number(params.get("page") ?? "0");
      if (!Number.isSafeInteger(page) || page < 0) throw new JiraRequestError(400, "Invalid page.");
      const entries = state?.published ? store.resourcePage(scope, state.published, kind as ResourceKind, key, page) : [];
      const total = state?.published ? store.resourceCount(scope, state.published, kind, key) : 0;
      const coverage = state?.published ? store.get<ResourceState>(scope, state.published, kind + "-state", key) : null;
      return privateJson({ entries, next: (page + 1) * 100 < total, total, coverage, at: state?.completedAt });
    }
    const project = params.get("project") ?? "";
    const page = Number(params.get("page") ?? "0");
    if (!Number.isSafeInteger(page) || page < 0) throw new JiraRequestError(400, "Invalid page.");
    const report = store.report(scope, project);
    const issues = state?.published ? store.issuePage(scope, state.published, project, page) : [];
    const snapshots = store.snapshots(scope);
    const historicalProjects = snapshots.flatMap((snapshot) => Object.keys((snapshot.byProject ?? {}) as Record<string, unknown>));
    return privateJson({ state, workerAlive: store.workerAlive(), report, projects: [...new Set([...(store.report(scope)?.projects ?? []), ...historicalProjects])].sort(), snapshots, issues, next: (page + 1) * 100 < (report?.count ?? 0) });
  } catch (error) { return actionError(error); } finally { store?.close(); }
}
export async function POST(request: Request) {
  let store: SyncStore | null = null;
  try {
    requireSameOrigin(request);
    const { account, auth } = await liveVisitor();
    const input = await request.json();
    if (!input || !["start", "pause", "resume"].includes(input.action)) throw new JiraRequestError(400, "Choose Start, Pause, or Resume.");
    store = new SyncStore();
    const state = store.configure(syncScope(account.id, auth), account.id, input.action !== "pause", input.action === "start" || input.action === "resume");
    return privateJson({ state, workerAlive: store.workerAlive() });
  } catch (error) {
    if (error instanceof Error && error.message.includes("step is running")) return privateJson({ error: error.message }, 409);
    return actionError(error);
  } finally { store?.close(); }
}
