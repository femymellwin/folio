import { SyncStore } from "../src/lib/sync-store.ts";
import { runWorkerStep } from "../src/lib/sync-worker.ts";

const store = new SyncStore();
let stopped = false;
process.on("SIGINT", () => { stopped = true; });
process.on("SIGTERM", () => { stopped = true; });
console.log("Folio sync worker running. Only enabled account syncs will be processed.");
while (!stopped) {
  try { await runWorkerStep(store); } catch { console.error("Sync worker step failed; durable checkpoints will be retried."); }
  await new Promise((resolve) => setTimeout(resolve, 1000));
}
store.close();
