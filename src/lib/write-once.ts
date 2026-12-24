import { JiraRequestError } from "./jira.ts";
import type { SyncStore } from "./sync-store.ts";
export async function writeOnce(store: SyncStore, scope: string, id: string, payload: string, operation: () => Promise<unknown>) {
  const existing = store.db.prepare("SELECT * FROM writes WHERE scope=? AND id=?").get(scope, id);
  if (existing) {
    if (existing.payload !== payload) throw new JiraRequestError(409, "This request ID belongs to a different action.");
    if (existing.state === "done") return JSON.parse(String(existing.body)) as Record<string, unknown>;
    if (existing.state === "failed") {
      const previous = JSON.parse(String(existing.body)) as { error: string; status: number };
      throw new JiraRequestError(previous.status, previous.error);
    }
    throw new JiraRequestError(409, "This action is pending or its outcome is unknown. Check Jira before creating another request.");
  }
  const changes = store.db.prepare("INSERT OR IGNORE INTO writes(scope,id,payload,state) VALUES(?,?,?,'pending')").run(scope, id, payload).changes;
  if (!changes) throw new JiraRequestError(409, "This request is already being processed.");
  try {
    const result = await operation();
    const response = { ok: true, result, message: "Jira action completed. Refresh the live view; synced reports update after the next sweep." };
    store.db.prepare("UPDATE writes SET state='done',body=? WHERE scope=? AND id=?").run(JSON.stringify(response), scope, id);
    return response;
  } catch (error) {
    // Only definitive client errors are recorded as failed. Unknown outcomes stay pending.
    if (error instanceof JiraRequestError && error.status >= 400 && error.status < 500) store.db.prepare("UPDATE writes SET state='failed',body=? WHERE scope=? AND id=?").run(JSON.stringify({ error: error.message, status: error.status }), scope, id);
    throw error;
  }
}
