import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
const dataDir = () => process.env.FOLIO_DATA_DIR || path.join(process.cwd(), 'data');
function securityDb() {
  fs.mkdirSync(dataDir(), { recursive: true, mode: 0o700 });
  const file = path.join(dataDir(), 'security.sqlite');const db = new DatabaseSync(file);
  db.exec('PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS limits (key TEXT PRIMARY KEY, hits INTEGER NOT NULL, reset INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS audit (at TEXT NOT NULL, actor TEXT NOT NULL, source TEXT NOT NULL, event TEXT NOT NULL);');
  fs.chmodSync(file, 0o600);return db;
}
export function expectedOrigin(request: Request) {
  return process.env.FOLIO_ORIGIN || new URL(new URL(request.url).protocol + "//" + (request.headers.get("host") || new URL(request.url).host)).origin;
}
export function allowedMutation(request: Request) {
  return request.headers.get('X-Folio-Action') === '1' && request.headers.get('origin') === expectedOrigin(request) && request.headers.get('sec-fetch-site') !== 'cross-site';
}
/** Hash identifiers; never store email, IP, credential, or request body in the limiter. */
export function rateLimit(request: Request, action: string, email = '', now = Date.now()): number {
  // Trust this header only when the documented reverse proxy overwrites it.
  const ip = process.env.FOLIO_TRUST_PROXY === '1' ? request.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'unknown' : 'single-host';
  const hash = (value: string) => createHash('sha256').update(value).digest('hex');
  const keys = [{ key: hash(action + ':ip:' + ip), max: 40 }, ...(email ? [{ key: hash(action + ':email:' + email.trim().toLowerCase()), max: 12 }] : [])];
  const db = securityDb();
  try {
    db.exec('BEGIN IMMEDIATE');db.prepare('DELETE FROM limits WHERE reset<=?').run(now);
    let retry = 0;
    for (const entry of keys) {
      const row = db.prepare('SELECT hits,reset FROM limits WHERE key=?').get(entry.key);
      if (row && Number(row.hits) >= entry.max) retry = Math.max(retry, Math.ceil((Number(row.reset) - now) / 1000));
    }
    if (!retry) for (const entry of keys) db.prepare('INSERT INTO limits VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET hits=hits+1').run(entry.key, now + 15*60_000);
    db.exec('COMMIT');return retry;
  } finally { db.close(); }
}
export function auditConnection(accountId: string, source: 'jira' | 'ado' | 'github' | 'account', event: 'connect' | 'disconnect' | 'rescan' | 'delete' | 'add-token') {
  const db=securityDb();try { db.prepare('INSERT INTO audit VALUES(?,?,?,?)').run(new Date().toISOString(),createHash('sha256').update(accountId).digest('hex'),source,event); db.prepare("DELETE FROM audit WHERE at < ?").run(new Date(Date.now()-90*86400000).toISOString()); } finally { db.close(); }
}
export function guardMutation(request: Request, action: string, email = ''): Response | null {
  if (!allowedMutation(request)) return Response.json({error:'Submit this action from Folio.'},{status:403});
  const retry=rateLimit(request,action,email);return retry ? Response.json({error:'Too many attempts. Please try again later.'},{status:429,headers:{'Retry-After':String(retry),'Cache-Control':'no-store'}}) : null;
}
