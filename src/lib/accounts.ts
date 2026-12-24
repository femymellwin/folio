import {workspaceSourceEnabled} from "./workspace-sources.ts";
import { githubConnections, type GitHubCredential, type GitHubKey } from "./github.ts";
import type {WorkspaceSources} from "./workspace-sources";
import type {WorkspaceProfile} from "./workspace-profile";
import { clearGitHubCache } from "./github-cache.ts";
import type { OrgCheck } from "./ado-discovery";
import { clearAdoCache } from "./ado-cache.ts";
import { clearJiraCache } from "./jira-cache.ts";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { hashSessionId, isSealed, seal, unseal } from "./secrets.ts";
import { refreshTokens, type OAuthProvider, type OAuthTokens } from "./oauth.ts";

export class AccountError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AccountError";
  }
}

export type JiraKey = {
  site: string;
  email: string;
  token: string;
  /** With Atlassian sign-in, `site` is the API base and this is the real Jira address for links. */
  browse?: string;
};

/** Sign-in (OAuth) bookkeeping kept next to an encrypted access token. */
type OAuthMeta = { auth?: "oauth"; refreshSealed?: string; expiresAt?: number; tenant?: string; id?: string };

/** Azure DevOps personal access token plus the organizations it is used for. */
export type AdoKey = {
  token: string;
  orgs: string[];
  user: string;
  checks?: OrgCheck[];
  /** Extra tokens, usually from other Microsoft Entra tenants, and the organizations each one reads. */
  extra?: { token: string; orgs: string[]; user: string }[];
};

// On disk, tokens are only ever kept encrypted (tokenSealed). `token` exists only on
// legacy files and is migrated to tokenSealed the next time the store is opened.
type StoredJira = { site: string; email: string; token?: string; tokenSealed?: string; browse?: string } & OAuthMeta;
type StoredAdoExtra = { orgs: string[]; user: string; tokenSealed: string; savedAt: string; checks?: OrgCheck[] } & OAuthMeta;
type StoredAdo = StoredAdoExtra & { more?: StoredAdoExtra[] };

type StoredGitHub={org:string;user:string;tokenSealed:string;savedAt:string;more?:StoredGitHub[]};

type StoredAccount = {
  id: string;
  name: string;
  email: string;
  passwordSalt: string;
  passwordHash: string;
  jira: StoredJira | null;
  ado?: StoredAdo | null;
  github?:StoredGitHub|null;
  theme?: "system" | "light" | "dark";
  profile?: WorkspaceProfile | null;
  workspaceSources?:WorkspaceSources;
};

type StoredSession = {
  id: string;
  kind: "account" | "sample";
  accountId: string | null;
  expiresAt: number;
};

type Store = {
  accounts: StoredAccount[];
  sessions: StoredSession[];
};

export type PublicAccount = {
  workspaceSources?:WorkspaceSources;
  id: string;
  name: string;
  email: string;
};

export type Visitor =
  | { kind: "sample" }
  | { kind: "account"; account: PublicAccount; jira: JiraKey | null; ado: AdoKey | null; github?:GitHubKey|null };

const jiraContext = (accountId: string) => "jira:" + accountId;
const adoContext = (accountId: string) => "ado:" + accountId;

function openJira(account: StoredAccount): JiraKey | null {
  if (!account.jira) return null;
  const token = account.jira.tokenSealed ? unseal(account.jira.tokenSealed, jiraContext(account.id)) : account.jira.token ?? null;
  // A token that no longer decrypts (key rotated or file tampered) behaves as "not connected".
  return token ? { site: account.jira.site, email: account.jira.email, token, ...(account.jira.browse ? { browse: account.jira.browse } : {}) } : null;
}

function openAdo(account: StoredAccount): AdoKey | null {
  if (!account.ado) return null;
  const token = unseal(account.ado.tokenSealed, adoContext(account.id));
  if (!token) return null;
  const extra = (account.ado.more ?? []).flatMap((entry) => { const value = unseal(entry.tokenSealed, adoContext(account.id) + ":extra"); return value ? [{ token: value, orgs: entry.orgs, user: entry.user }] : []; });
  const orgs = [...new Set([...account.ado.orgs, ...extra.flatMap((entry) => entry.orgs)])];
  return { token, orgs, user: account.ado.user, checks: mergeChecks([account.ado.checks ?? [], ...(account.ado.more ?? []).map((entry) => entry.checks ?? [])]), extra };
}

function githubStoredEntries(account:StoredAccount){return account.github?[account.github,...(account.github.more??[])]:[];}
function githubEntryContext(accountId:string,entry:StoredGitHub,primary:boolean){return primary?"github:"+accountId:"github:"+accountId+":org:"+entry.org;}
function openGitHub(account:StoredAccount):GitHubKey|null {
  const entries=githubStoredEntries(account).flatMap((entry,index)=>{const token=unseal(entry.tokenSealed,githubEntryContext(account.id,entry,index===0));return token?[{token,org:entry.org,user:entry.user}]:[];});
  return entries.length?{...entries[0],extra:entries.slice(1)}:null;
}
function storeGitHubConnections(account:StoredAccount,keys:GitHubCredential[],updated:Set<string>){
  const dates=new Map(githubStoredEntries(account).map(entry=>[entry.org,entry.savedAt]));
  const entries=keys.map((key,index)=>({org:key.org,user:key.user,tokenSealed:seal(key.token,githubEntryContext(account.id,{...key,tokenSealed:"",savedAt:""},index===0)),savedAt:updated.has(key.org)?new Date().toISOString():dates.get(key.org)??new Date().toISOString()}));
  account.github=entries.length?{...entries[0],more:entries.slice(1)}:null;
}
export async function saveGitHubConnections(accountId:string,keys:GitHubCredential[]){
  clearGitHubCache(accountId);
  await withStore(store=>{const account=store.accounts.find(item=>item.id===accountId);if(!account)throw new AccountError("Sign in again.");const current=openGitHub(account);const merged=new Map((current?githubConnections(current):[]).map(key=>[key.org,key]));for(const key of keys)merged.set(key.org,key);storeGitHubConnections(account,[...merged.values()],new Set(keys.map(key=>key.org)));});
}
export async function saveGitHubKey(accountId:string,key:GitHubKey){return saveGitHubConnections(accountId,githubConnections(key));}
export async function clearGitHubKey(accountId:string,org?:string){
  clearGitHubCache(accountId);
  await withStore(store=>{const account=store.accounts.find(item=>item.id===accountId);if(!account)return;const current=openGitHub(account);if(!org||!current){account.github=null;return;}storeGitHubConnections(account,githubConnections(current).filter(key=>key.org!==org.toLowerCase()),new Set());});
}

const CHECK_RANK: Record<OrgCheck["state"], number> = { reachable: 3, empty: 2, unavailable: 1, denied: 0 };
/** One verdict per organization: the best answer any token got. */
function mergeChecks(lists: OrgCheck[][]) {
  const best = new Map<string, OrgCheck>();
  for (const check of lists.flat()) { const seen = best.get(check.org); if (!seen || CHECK_RANK[check.state] > CHECK_RANK[seen.state]) best.set(check.org, check); }
  return [...best.values()];
}

function migrate(store: Store) {
  for (const account of store.accounts) {
    if (account.jira && account.jira.token && !isSealed(account.jira.tokenSealed)) {
      account.jira = { site: account.jira.site, email: account.jira.email, tokenSealed: seal(account.jira.token, jiraContext(account.id)) };
    } else if (account.jira?.token) {
      delete account.jira.token;
    }
  }
}

export type ConnectionStatus = {
  github?: {org:string;user:string;savedAt:string;ok:boolean;connections?:{org:string;user:string;savedAt:string;ok:boolean}[]}|null;
  jira: { site: string; email: string; ok: boolean } | null;
  ado: { orgs: string[]; user: string; savedAt: string; checks?: OrgCheck[]; tokens?: number; ok: boolean } | null;
};

const SESSION_MS = 1000 * 60 * 60 * 24 * 14;
let queue: Promise<void> = Promise.resolve();

export function hashPassword(password: string, salt = crypto.randomBytes(16).toString("hex")) {
  const passwordHash = crypto.scryptSync(password, salt, 32).toString("hex");
  return { passwordSalt: salt, passwordHash };
}

export function passwordMatches(password: string, salt: string, expected: string) {
  const actual = crypto.scryptSync(password, salt, 32);
  const stored = Buffer.from(expected, "hex");
  if (actual.length !== stored.length) return false;
  return crypto.timingSafeEqual(actual, stored);
}

export async function registerAccount(input: { name: string; email: string; password: string }) {
  const name = cleanName(input.name);
  const email = cleanEmail(input.email);
  const password = cleanPassword(input.password);
  return withStore((store) => {
    if (store.accounts.some((account) => account.email === email)) {
      throw new AccountError("An account with that email already exists. Sign in instead.");
    }
    const account: StoredAccount = {
      id: crypto.randomBytes(16).toString("hex"),
      name,
      email,
      ...hashPassword(password),
      jira: null,
    };
    store.accounts.push(account);
    const session = createSession(store, "account", account.id);
    return { sessionId: session.id, account: publicAccount(account), jira: null, ado: null, github:null };
  });
}

export async function loginAccount(input: { email: string; password: string }) {
  const email = cleanEmail(input.email);
  const password = typeof input.password === "string" ? input.password : "";
  return withStore((store) => {
    const account = store.accounts.find((item) => item.email === email);
    if (!account || !passwordMatches(password, account.passwordSalt, account.passwordHash)) {
      throw new AccountError("That email and password do not match.");
    }
    const session = createSession(store, "account", account.id);
    return { sessionId: session.id, account: publicAccount(account), jira: openJira(account), ado: openAdo(account), github:openGitHub(account) };
  });
}

export async function openSampleSession() {
  return withStore((store) => createSession(store, "sample", null).id);
}

export async function findSession(sessionId: string): Promise<Visitor | null> {
  const visitor = await readSession(sessionId);
  if (visitor?.kind !== "account" || !(await renewSignIns(visitor.account.id))) return visitor;
  return readSession(sessionId);
}

function readSession(sessionId: string): Promise<Visitor | null> {
  return withStore((store) => {
    const now = Date.now();
    store.sessions = store.sessions.filter((session) => session.expiresAt > now);
    if (!sessionId) return null;
    const hashed = hashSessionId(sessionId);
    const session = store.sessions.find((item) => item.id === hashed);
    if (!session) return null;
    if (session.kind === "sample") return { kind: "sample" };
    const account = store.accounts.find((item) => item.id === session.accountId);
    if (!account) return null;
    return { kind: "account", account: publicAccount(account), jira: openJira(account), ado: openAdo(account), github:openGitHub(account) };
  });
}

const SOON = 5 * 60_000;
const renewing = new Map<string, Promise<boolean>>();
/** Refresh sign-in tokens that expire within five minutes. Network calls happen outside the store lock. */
function renewSignIns(accountId: string): Promise<boolean> {
  const running = renewing.get(accountId);
  if (running) return running;
  const work = (async () => {
    const due = await withStore((store) => {
      const account = store.accounts.find((item) => item.id === accountId);
      if (!account) return [];
      const list: { slot: string; provider: OAuthProvider; refresh: string; tenant?: string }[] = [];
      const check = (slot: string, provider: OAuthProvider, meta: OAuthMeta | null | undefined) => {
        if (meta?.auth !== "oauth" || !meta.refreshSealed || (meta.expiresAt ?? 0) > Date.now() + SOON) return;
        const refresh = unseal(meta.refreshSealed, refreshContext(accountId, slot));
        if (refresh) list.push({ slot, provider, refresh, tenant: meta.tenant });
      };
      if(workspaceSourceEnabled(account.workspaceSources,"jira"))check("jira", "atlassian", account.jira);
      if(workspaceSourceEnabled(account.workspaceSources,"ado"))check("ado", "microsoft", account.ado);
      (account.ado?.more ?? []).forEach((entry) => { if (entry.id&&workspaceSourceEnabled(account.workspaceSources,"ado")) check("ado:" + entry.id, "microsoft", entry); });
      return list;
    });
    if (!due.length) return false;
    const fresh = await Promise.all(due.map(async (item) => ({ item, tokens: await refreshTokens(item.provider, item.refresh, item.tenant).catch(() => null) })));
    await withStore((store) => {
      const account = store.accounts.find((entry) => entry.id === accountId);
      if (!account) return;
      for (const { item, tokens } of fresh) {
        const target: (OAuthMeta & { tokenSealed?: string }) | null | undefined = item.slot === "jira" ? account.jira : item.slot === "ado" ? account.ado : account.ado?.more?.find((entry) => "ado:" + entry.id === item.slot);
        if (!target) continue;
        if (!tokens) { target.expiresAt = Number.MAX_SAFE_INTEGER; target.tokenSealed = seal("Bearer expired", item.slot === "jira" ? jiraContext(accountId) : item.slot === "ado" ? adoContext(accountId) : adoContext(accountId) + ":extra"); continue; }
        target.tokenSealed = seal("Bearer " + tokens.access, item.slot === "jira" ? jiraContext(accountId) : item.slot === "ado" ? adoContext(accountId) : adoContext(accountId) + ":extra");
        target.refreshSealed = seal(tokens.refresh, refreshContext(accountId, item.slot));
        target.expiresAt = tokens.expiresAt;
      }
    });
    clearJiraCache(accountId);
    return true;
  })().finally(() => renewing.delete(accountId));
  renewing.set(accountId, work);
  return work;
}
const refreshContext = (accountId: string, slot: string) => `refresh:${slot}:${accountId}`;

/** Jira through "Sign in with Atlassian": the access and refresh tokens are kept encrypted. */
export async function saveJiraSignIn(accountId: string, input: { site: string; browse: string; email: string; tokens: OAuthTokens }) {
  clearJiraCache(accountId);
  await withStore((store) => {
    const account = store.accounts.find((item) => item.id === accountId);
    if (!account) throw new AccountError("Sign in again to connect Jira.");
    account.jira = { site: input.site, browse: input.browse, email: input.email, tokenSealed: seal("Bearer " + input.tokens.access, jiraContext(account.id)), auth: "oauth", refreshSealed: seal(input.tokens.refresh, refreshContext(account.id, "jira")), expiresAt: input.tokens.expiresAt };
  });
}

/** Azure DevOps through "Sign in with Microsoft". `add` keeps existing tokens and covers extra organizations. */
export async function saveAdoSignIn(accountId: string, input: { tokens: OAuthTokens; tenant: string; orgs: string[]; user: string; checks?: OrgCheck[]; add: boolean }) {
  clearAdoCache(accountId);
  await withStore((store) => {
    const account = store.accounts.find((item) => item.id === accountId);
    if (!account) throw new AccountError("Sign in again to connect Azure DevOps.");
    const meta = { auth: "oauth" as const, expiresAt: input.tokens.expiresAt, tenant: input.tenant, savedAt: new Date().toISOString(), user: input.user, checks: input.checks };
    if (input.add && account.ado) {
      const others = (account.ado.more ?? []).map((entry) => ({ ...entry, orgs: entry.orgs.filter((org) => !input.orgs.includes(org)) })).filter((entry) => entry.orgs.length);
      account.ado.orgs = account.ado.orgs.filter((org) => !input.orgs.includes(org));
      const id = crypto.randomBytes(9).toString("base64url");
      account.ado.more = [...others.slice(-4), { ...meta, id, orgs: input.orgs, tokenSealed: seal("Bearer " + input.tokens.access, adoContext(account.id) + ":extra"), refreshSealed: seal(input.tokens.refresh, refreshContext(account.id, "ado:" + id)) }];
    } else {
      account.ado = { ...meta, orgs: input.orgs, tokenSealed: seal("Bearer " + input.tokens.access, adoContext(account.id)), refreshSealed: seal(input.tokens.refresh, refreshContext(account.id, "ado")), more: account.ado?.more ?? [] };
    }
  });
}

export async function saveJiraKey(accountId: string, jira: JiraKey) {
  clearJiraCache(accountId);
  await withStore((store) => {
    const account = store.accounts.find((item) => item.id === accountId);
    if (!account) throw new AccountError("Sign in again to save this key.");
    account.jira = { site: jira.site, email: jira.email, tokenSealed: seal(jira.token, jiraContext(account.id)) };
  });
}

export async function saveAdoKey(accountId: string, ado: AdoKey) {
  clearAdoCache(accountId);
  await withStore((store) => {
    const account = store.accounts.find((item) => item.id === accountId);
    if (!account) throw new AccountError("Sign in again to save this token.");
    // The primary token keeps the organizations no extra token covers; extra tokens are kept as they are.
    const more = account.ado?.more ?? [];
    const covered = new Set(more.flatMap((entry) => entry.orgs));
    account.ado = { orgs: ado.orgs.filter((org) => !covered.has(org)), user: ado.user, tokenSealed: seal(ado.token, adoContext(account.id)), savedAt: new Date().toISOString(), checks: ado.checks, more };
  });
}

/** Add a token for organizations the existing one cannot read (for example another tenant). */
export async function addAdoToken(accountId: string, ado: { token: string; orgs: string[]; user: string; checks?: OrgCheck[] }) {
  clearAdoCache(accountId);
  await withStore((store) => {
    const account = store.accounts.find((item) => item.id === accountId);
    if (!account?.ado) throw new AccountError("Connect your first Azure DevOps token before adding another.");
    const others = (account.ado.more ?? []).map((entry) => ({ ...entry, orgs: entry.orgs.filter((org) => !ado.orgs.includes(org)) })).filter((entry) => entry.orgs.length);
    account.ado.orgs = account.ado.orgs.filter((org) => !ado.orgs.includes(org));
    account.ado.more = [...others, { orgs: ado.orgs, user: ado.user, tokenSealed: seal(ado.token, adoContext(account.id) + ":extra"), savedAt: new Date().toISOString(), checks: ado.checks }].slice(-5);
  });
}

export async function clearAdoKey(accountId: string) {
  clearAdoCache(accountId);
  await withStore((store) => {
    const account = store.accounts.find((item) => item.id === accountId);
    if (account) account.ado = null;
  });
}

/** What the browser may know about connections: never the tokens themselves. */
export async function connectionStatus(accountId: string): Promise<ConnectionStatus> {
  return withStore((store) => {
    const account = store.accounts.find((item) => item.id === accountId);
    if (!account) return { jira: null, ado: null, github:null };
    return {
      github:account.github?{org:account.github.org,user:account.github.user,savedAt:account.github.savedAt,ok:!!openGitHub(account),connections:githubStoredEntries(account).map((entry,index)=>({org:entry.org,user:entry.user,savedAt:entry.savedAt,ok:!!unseal(entry.tokenSealed,githubEntryContext(account.id,entry,index===0))}))}:null,
      jira: account.jira ? { site: account.jira.site, email: account.jira.email, ok: !!openJira(account) } : null,
      ado: account.ado ? (() => { const open = openAdo(account); return { orgs: open?.orgs ?? account.ado.orgs, user: account.ado.user, savedAt: account.ado.savedAt, checks: open?.checks ?? account.ado.checks, tokens: 1 + (account.ado.more?.length ?? 0), ok: !!open }; })() : null,
    };
  });
}

export async function clearJiraKey(accountId: string) {
  clearJiraCache(accountId);
  await withStore((store) => {
    const account = store.accounts.find((item) => item.id === accountId);
    if (account) account.jira = null;
  });
}

export async function endSession(sessionId: string) {
  await withStore((store) => {
    const hashed = hashSessionId(sessionId);
    store.sessions = store.sessions.filter((session) => session.id !== hashed);
  });
}

function createSession(store: Store, kind: StoredSession["kind"], accountId: string | null) {
  const id = crypto.randomBytes(32).toString("base64url");
  store.sessions.push({ id: hashSessionId(id), kind, accountId, expiresAt: Date.now() + SESSION_MS });
  // The raw id goes to the browser cookie only; the store keeps its hash.
  return { id };
}

function publicAccount(account: StoredAccount): PublicAccount {
  return { id: account.id, name: account.name, email: account.email,workspaceSources:account.workspaceSources??null };
}

function cleanName(value: string) {
  const name = value.trim().replace(/\s+/g, " ");
  if (name.length < 1 || name.length > 60) throw new AccountError("Enter your name.");
  return name;
}

function cleanEmail(value: string) {
  const email = value.trim().toLowerCase();
  if (email.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new AccountError("Enter a valid email.");
  }
  return email;
}

function cleanPassword(value: string) {
  if (value.length < 12 || value.length > 200) throw new AccountError("Use a unique passphrase of 12–200 characters.");
  return value;
}

function withStore<T>(change: (store: Store) => T): Promise<T> {
  const run = queue.then(() => {
    const loaded = readStore();
    migrate(loaded.store);
    const result = change(loaded.store);
    if (!loaded.writable) throw new AccountError("Folio could not read its account file.");
    writeStore(loaded.store);
    return result;
  });
  queue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function readStore(): { store: Store; writable: boolean } {
  const file = storePath();
  if (!fs.existsSync(file)) return { store: { accounts: [], sessions: [] }, writable: true };
  try {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as Partial<Store>;
    if (!Array.isArray(parsed.accounts) || !Array.isArray(parsed.sessions)) {
      return { store: { accounts: [], sessions: [] }, writable: false };
    }
    return { store: { accounts: parsed.accounts, sessions: parsed.sessions }, writable: true };
  } catch {
    return { store: { accounts: [], sessions: [] }, writable: false };
  }
}

function writeStore(store: Store) {
  const file = storePath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temporary = `${file}.tmp`;
  fs.writeFileSync(temporary, JSON.stringify(store), { mode: 0o600 });
  fs.renameSync(temporary, file);
}

function storePath() {
  return path.join(process.env.FOLIO_DATA_DIR || path.join(process.cwd(), "data"), "folio.json");
}

// Server-only worker access. Callers must match the connection fingerprint before syncing.
export async function accountConnection(accountId: string) {
  return withStore((store) => {
    const account = store.accounts.find((item) => item.id === accountId);
    return account ? openJira(account) : null;
  });
}

export async function accountPreferences(accountId: string, theme?: "system" | "light" | "dark",profile?:WorkspaceProfile|null,workspaceSources?:WorkspaceSources) {
  return withStore(store => { const account = store.accounts.find(item => item.id === accountId); if (!account) throw new AccountError("Sign in again."); if (theme) account.theme = theme; if(profile!==undefined)account.profile=profile;if(workspaceSources!==undefined)account.workspaceSources=workspaceSources; return { theme: account.theme ?? "system",profile:account.profile??null,workspaceSources:account.workspaceSources??null }; });
}
export async function deleteAccount(accountId: string, password: string, wipe: () => void = () => {}) {
  return withStore(store => {
    const account = store.accounts.find(item => item.id === accountId);
    if (!account || password.length > 200 || !passwordMatches(password, account.passwordSalt, account.passwordHash)) throw new AccountError("Confirm your current password to delete this account.");
    wipe();
    store.accounts = store.accounts.filter(item => item.id !== accountId);
    store.sessions = store.sessions.filter(item => item.accountId !== accountId);
    clearAdoCache(accountId);
    clearJiraCache(accountId);
    clearGitHubCache(accountId);
  });
}
