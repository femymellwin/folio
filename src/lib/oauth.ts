import crypto from "node:crypto";

/**
 * "Sign in with Microsoft" (Azure DevOps) and "Sign in with Atlassian" (Jira Cloud).
 * Authorization code flow with PKCE and a confidential client. Folio receives delegated,
 * read-only access with exactly the permissions the person already has; it never sees a password.
 */
export type OAuthProvider = "microsoft" | "atlassian";
export type OAuthTokens = { access: string; refresh: string; expiresAt: number };

/** Azure DevOps' resource id in Microsoft Entra; user_impersonation is its only delegated scope. */
const ADO_SCOPE = "499b84ac-1321-427f-aa17-267ca6975798/user_impersonation offline_access openid profile email";
const ATLASSIAN_SCOPE = "read:jira-work read:jira-user offline_access";
const HOSTS = new Set(["login.microsoftonline.com", "auth.atlassian.com", "api.atlassian.com"]);

export class OAuthError extends Error {
  constructor(message: string) { super(message); this.name = "OAuthError"; }
}

function config(provider: OAuthProvider) {
  const id = provider === "microsoft" ? process.env.FOLIO_MS_CLIENT_ID : process.env.FOLIO_ATLASSIAN_CLIENT_ID;
  const secret = provider === "microsoft" ? process.env.FOLIO_MS_CLIENT_SECRET : process.env.FOLIO_ATLASSIAN_CLIENT_SECRET;
  return id && secret ? { id, secret } : null;
}

/** Which sign-in buttons to show. Nothing secret leaves the server. */
export function oauthProviders() {
  return { microsoft: !!config("microsoft"), atlassian: !!config("atlassian") };
}

const TENANT = /^(organizations|common|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[a-z0-9.-]+\.[a-z]{2,})$/i;
export function safeTenant(tenant: string | null | undefined) {
  const value = (tenant ?? "").trim() || process.env.FOLIO_MS_TENANT || "organizations";
  if (!TENANT.test(value)) throw new OAuthError("That Microsoft tenant does not look valid.");
  return value;
}

export function redirectUri(provider: OAuthProvider, origin: string) {
  const base = (process.env.FOLIO_PUBLIC_URL || origin).replace(/\/$/, "");
  return `${base}/api/oauth/${provider}/callback`;
}

export function pkce() {
  const verifier = crypto.randomBytes(32).toString("base64url");
  const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge, state: crypto.randomBytes(24).toString("base64url") };
}

export function authorizeUrl(provider: OAuthProvider, input: { state: string; challenge: string; redirect: string; tenant?: string; hint?: string }) {
  const app = config(provider);
  if (!app) throw new OAuthError(`Sign in with ${provider === "microsoft" ? "Microsoft" : "Atlassian"} is not set up on this Folio server.`);
  if (provider === "microsoft") {
    const url = new URL(`https://login.microsoftonline.com/${encodeURIComponent(safeTenant(input.tenant))}/oauth2/v2.0/authorize`);
    url.search = new URLSearchParams({ client_id: app.id, response_type: "code", redirect_uri: input.redirect, response_mode: "query", scope: ADO_SCOPE, state: input.state, code_challenge: input.challenge, code_challenge_method: "S256", prompt: "select_account", ...(input.hint ? { login_hint: input.hint } : {}) }).toString();
    return url.toString();
  }
  const url = new URL("https://auth.atlassian.com/authorize");
  url.search = new URLSearchParams({ audience: "api.atlassian.com", client_id: app.id, scope: ATLASSIAN_SCOPE, redirect_uri: input.redirect, state: input.state, response_type: "code", prompt: "consent", code_challenge: input.challenge, code_challenge_method: "S256" }).toString();
  return url.toString();
}

async function post(url: string, body: Record<string, string>, json: boolean) {
  if (!HOSTS.has(new URL(url).host)) throw new OAuthError("Blocked request to an unexpected host.");
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: json ? { "Content-Type": "application/json", Accept: "application/json" } : { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: json ? JSON.stringify(body) : new URLSearchParams(body).toString(),
      signal: AbortSignal.timeout(20_000), cache: "no-store", redirect: "manual",
    });
  } catch { throw new OAuthError("Could not reach the sign-in service. Check your network and try again."); }
  const data = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (!response.ok || typeof data.access_token !== "string") {
    const reason = typeof data.error_description === "string" ? data.error_description.split(/\r?\n/)[0].slice(0, 220) : typeof data.error === "string" ? data.error : `HTTP ${response.status}`;
    throw new OAuthError(`Sign-in was not completed: ${reason}`);
  }
  return { access: data.access_token, refresh: typeof data.refresh_token === "string" ? data.refresh_token : "", expiresAt: Date.now() + (Number(data.expires_in) || 3600) * 1000 } satisfies OAuthTokens;
}

function tokenUrl(provider: OAuthProvider, tenant?: string) {
  return provider === "microsoft" ? `https://login.microsoftonline.com/${encodeURIComponent(safeTenant(tenant))}/oauth2/v2.0/token` : "https://auth.atlassian.com/oauth/token";
}

export async function exchangeCode(provider: OAuthProvider, input: { code: string; verifier: string; redirect: string; tenant?: string }) {
  const app = config(provider);
  if (!app) throw new OAuthError("This sign-in is not set up on this Folio server.");
  const body = { grant_type: "authorization_code", client_id: app.id, client_secret: app.secret, code: input.code, redirect_uri: input.redirect, code_verifier: input.verifier, ...(provider === "microsoft" ? { scope: ADO_SCOPE } : {}) };
  return post(tokenUrl(provider, input.tenant), body, provider === "atlassian");
}

export async function refreshTokens(provider: OAuthProvider, refresh: string, tenant?: string): Promise<OAuthTokens> {
  const app = config(provider);
  if (!app || !refresh) throw new OAuthError("Sign in again to keep reading your data.");
  const body = { grant_type: "refresh_token", client_id: app.id, client_secret: app.secret, refresh_token: refresh, ...(provider === "microsoft" ? { scope: ADO_SCOPE } : {}) };
  const tokens = await post(tokenUrl(provider, tenant), body, provider === "atlassian");
  return { ...tokens, refresh: tokens.refresh || refresh };
}

/** Jira Cloud sites this Atlassian sign-in can read. */
export async function atlassianSites(access: string) {
  const response = await fetch("https://api.atlassian.com/oauth/token/accessible-resources", { headers: { Authorization: `Bearer ${access}`, Accept: "application/json" }, signal: AbortSignal.timeout(20_000), cache: "no-store" });
  if (!response.ok) throw new OAuthError("Atlassian did not list any Jira sites for this sign-in.");
  const list = await response.json() as { id?: string; url?: string; name?: string; scopes?: string[] }[];
  return list.filter((site) => site.id && site.url && (site.scopes ?? []).some((scope) => scope.includes("jira"))).map((site) => ({ cloudId: site.id!, url: site.url!.replace(/\/$/, ""), name: site.name ?? site.url! }));
}

export const atlassianApiBase = (cloudId: string) => `https://api.atlassian.com/ex/jira/${encodeURIComponent(cloudId)}`;
