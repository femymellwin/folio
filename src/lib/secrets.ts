import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Encrypts stored credentials (Jira and Azure DevOps tokens) with AES-256-GCM.
//
// The key never lives next to the data it protects:
//   1. FOLIO_SECRET_KEY (32 bytes, base64 or hex) when set — use this on shared servers,
//      injected from the host's secret store (Key Vault, Docker/K8s secret, etc.).
//   2. Otherwise a key file outside the data folder: FOLIO_KEY_FILE or ~/.folio/secret.key,
//      created once with owner-only permissions.
// Copying data/folio.json alone therefore does not reveal any token.

const PREFIX = "v1:";
let cached: Buffer | null = null;

function decodeKey(raw: string): Buffer {
  const value = raw.trim();
  const key = /^[0-9a-f]{64}$/i.test(value) ? Buffer.from(value, "hex") : Buffer.from(value, "base64");
  if (key.length !== 32) throw new Error("FOLIO_SECRET_KEY must be 32 bytes, encoded as base64 or 64 hex characters.");
  return key;
}

export function keyFilePath() {
  return process.env.FOLIO_KEY_FILE || path.join(os.homedir(), ".folio", "secret.key");
}

function loadKey(): Buffer {
  if (cached) return cached;
  if (process.env.FOLIO_SECRET_KEY) return (cached = decodeKey(process.env.FOLIO_SECRET_KEY));
  const file = keyFilePath();
  if (fs.existsSync(/* turbopackIgnore: true */ file)) return (cached = decodeKey(fs.readFileSync(/* turbopackIgnore: true */ file, "utf8")));
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const key = crypto.randomBytes(32);
  // "wx" fails if another process created the file first; then read theirs.
  try { fs.writeFileSync(file, key.toString("base64"), { mode: 0o600, flag: "wx" }); }
  catch { return (cached = decodeKey(fs.readFileSync(/* turbopackIgnore: true */ file, "utf8"))); }
  return (cached = key);
}

/** For tests only. */
export function resetKeyCache() { cached = null; }

/** Encrypt. `context` (for example the account id) is bound in, so a sealed value cannot be moved to another account. */
export function seal(plaintext: string, context: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", loadKey(), iv);
  cipher.setAAD(Buffer.from(context, "utf8"));
  const body = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return PREFIX + Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url");
}

/** Decrypt. Returns null when the value was tampered with, belongs to another context, or the key changed. */
export function unseal(sealed: string, context: string): string | null {
  if (!sealed.startsWith(PREFIX)) return null;
  try {
    const raw = Buffer.from(sealed.slice(PREFIX.length), "base64url");
    const decipher = crypto.createDecipheriv("aes-256-gcm", loadKey(), raw.subarray(0, 12));
    decipher.setAAD(Buffer.from(context, "utf8"));
    decipher.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}

export function isSealed(value: unknown): value is string {
  return typeof value === "string" && value.startsWith(PREFIX);
}

/** Session ids are bearer secrets: only their hash is stored. */
export function hashSessionId(id: string) {
  return crypto.createHash("sha256").update(id).digest("base64url");
}
