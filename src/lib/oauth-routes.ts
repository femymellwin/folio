import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { findSession, saveAdoSignIn, saveJiraSignIn } from "./accounts.ts";
import { adoTransport, verifyToken } from "./ado.ts";
import { discoverOrganizations } from "./ado-discovery.ts";
import { atlassianApiBase, atlassianSites, authorizeUrl, exchangeCode, OAuthError, pkce, redirectUri, safeTenant, type OAuthProvider } from "./oauth.ts";
import { seal, unseal } from "./secrets.ts";
import { SESSION_COOKIE } from "./session.ts";

const FLOW_COOKIE = "folio_oauth";
const FLOW_MAX_AGE = 600;
type Flow = { provider: OAuthProvider; state: string; verifier: string; tenant: string; add: boolean; accountId: string; at: number };

async function signedIn() {
  const visitor = await findSession((await cookies()).get(SESSION_COOKIE)?.value ?? "");
  return visitor?.kind === "account" ? visitor : null;
}

const home = (request: Request, query: Record<string, string>) => {
  const url = new URL("/", process.env.FOLIO_PUBLIC_URL || request.url);
  for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
  return url;
};

/** Step 1: remember a one-time state and PKCE verifier (encrypted, httpOnly), then send the browser to Microsoft or Atlassian. */
export async function startSignIn(request: Request, provider: OAuthProvider) {
  const visitor = await signedIn();
  if (!visitor) return NextResponse.redirect(home(request, { connect_error: "Sign in to Folio first, then connect." }));
  const params = new URL(request.url).searchParams;
  try {
    const tenant = provider === "microsoft" ? safeTenant(params.get("tenant")) : "";
    const { verifier, challenge, state } = pkce();
    const flow: Flow = { provider, state, verifier, tenant, add: params.get("add") === "1", accountId: visitor.account.id, at: Date.now() };
    const target = authorizeUrl(provider, { state, challenge, redirect: redirectUri(provider, new URL(request.url).origin), tenant, hint: visitor.account.email });
    const response = NextResponse.redirect(target);
    response.cookies.set(FLOW_COOKIE, seal(JSON.stringify(flow), "oauth-flow"), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/api/oauth", maxAge: FLOW_MAX_AGE });
    return response;
  } catch (error) {
    return NextResponse.redirect(home(request, { connect_error: error instanceof OAuthError ? error.message : "Could not start sign-in." }));
  }
}

/** Step 2: the provider sends the browser back with a code; trade it for tokens on the server and store them encrypted. */
export async function finishSignIn(request: Request, provider: OAuthProvider) {
  const params = new URL(request.url).searchParams;
  const jar = await cookies();
  const raw = jar.get(FLOW_COOKIE)?.value;
  const done = (query: Record<string, string>) => { const response = NextResponse.redirect(home(request, query)); response.cookies.set(FLOW_COOKIE, "", { path: "/api/oauth", maxAge: 0 }); return response; };
  const flow = raw ? (() => { try { return JSON.parse(unseal(raw, "oauth-flow") ?? "null") as Flow | null; } catch { return null; } })() : null;
  const visitor = await signedIn();
  if (params.get("error")) return done({ connect_error: (params.get("error_description") ?? params.get("error") ?? "Sign-in was cancelled.").split(/\r?\n/)[0].slice(0, 200) });
  if (!flow || !visitor || flow.provider !== provider || flow.accountId !== visitor.account.id || flow.state !== params.get("state") || Date.now() - flow.at > FLOW_MAX_AGE * 1000) {
    return done({ connect_error: "That sign-in link expired or did not match. Please try again." });
  }
  const code = params.get("code") ?? "";
  if (!code) return done({ connect_error: "The sign-in service did not return a code." });
  try {
    const tokens = await exchangeCode(provider, { code, verifier: flow.verifier, redirect: redirectUri(provider, new URL(request.url).origin), tenant: flow.tenant });
    if (provider === "microsoft") {
      const get = adoTransport("Bearer " + tokens.access);
      const profile = await verifyToken(get);
      const checks = await discoverOrganizations(get, profile.orgs);
      const reachable = checks.filter((check) => check.state === "reachable").map((check) => check.org);
      const add = flow.add && !!visitor.ado;
      const known = new Set((visitor.ado?.checks ?? []).filter((check) => check.state === "reachable").map((check) => check.org));
      const orgs = add ? reachable.filter((org) => !known.has(org)) : reachable;
      if (!orgs.length) return done({ connect_error: add ? "That Microsoft account reached no new organizations." : "Signed in, but this Microsoft account cannot read any Azure DevOps project." });
      await saveAdoSignIn(visitor.account.id, { tokens, tenant: flow.tenant, orgs, user: profile.user, checks, add });
      return done({ connected: "ado", orgs: String(orgs.length) });
    }
    const sites = await atlassianSites(tokens.access);
    const site = sites[0];
    if (!site) return done({ connect_error: "Atlassian did not grant access to any Jira site." });
    const base = atlassianApiBase(site.cloudId);
    const me = await fetch(base + "/rest/api/3/myself", { headers: { Authorization: "Bearer " + tokens.access, Accept: "application/json" }, signal: AbortSignal.timeout(20_000), cache: "no-store" }).then((response) => response.ok ? response.json() : {}).catch(() => ({})) as { emailAddress?: string };
    await saveJiraSignIn(visitor.account.id, { site: base, browse: site.url, email: me.emailAddress ?? visitor.account.email, tokens });
    return done({ connected: "jira", sites: String(sites.length) });
  } catch (error) {
    return done({ connect_error: error instanceof Error ? error.message.slice(0, 200) : "Sign-in failed." });
  }
}
