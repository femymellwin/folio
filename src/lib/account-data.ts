import { SyncStore } from './sync-store.ts';
/** Refuse deletion during an active worker lease so a late checkpoint cannot restore data. */
export function eraseSyncedAccount(accountId: string, store = new SyncStore(), knownScopes: string[] = []) {
  try { store.transaction(() => {
    const scopes = store.db.prepare('SELECT scope,lease_until FROM scopes WHERE owner=?').all(accountId);
    if (scopes.some(scope => Number(scope.lease_until) > Date.now())) throw new Error('A sync step is finishing. Pause sync and retry account deletion in a moment.');
    const owned = store.db.prepare('SELECT scope FROM scope_owners WHERE owner=?').all(accountId);
    const all = [...new Set([...scopes, ...owned].map(row => String(row.scope)).concat(knownScopes))];
    store.db.prepare('INSERT OR IGNORE INTO deleted_owners VALUES(?)').run(accountId);
    for (const scope of all) for (const table of ['objects','snapshots','writes','scopes','scope_owners']) store.db.prepare(`DELETE FROM ${table} WHERE scope=?`).run(scope);
  }); } finally { store.close(); }
}
