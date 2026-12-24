import { guardMutation, auditConnection } from "@/lib/service-security";
import { cookies } from "next/headers";
import { addAdoToken, clearAdoKey, findSession, saveAdoKey } from "@/lib/accounts";
import { AdoError, adoTransport, assertOrg, verifyToken } from "@/lib/ado";
import { discoverOrganizations } from "@/lib/ado-discovery";
import { SESSION_COOKIE } from "@/lib/session";

export const dynamic = "force-dynamic";
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

async function signedIn(request: Request) {
  // State-changing calls must come from the app itself (blocks cross-site form posts).
  if (request.headers.get("X-Folio-Action") !== "1") return null;
  const visitor = await findSession((await cookies()).get(SESSION_COOKIE)?.value ?? "");
  return visitor?.kind === "account" ? visitor : null;
}

/** Verify an Azure DevOps PAT, find the organizations it can read, and store it encrypted. */
export async function POST(request: Request) {
  const visitor = await signedIn(request);
  const rejected = guardMutation(request, "connect-ado", visitor?.account.email); if (rejected) return rejected;
  if (!visitor) return json({ error: "Sign in before connecting Azure DevOps." }, 401);
  const body = (await request.json().catch(() => null)) as { token?: unknown; orgs?: unknown; add?: unknown } | null;
  const token = typeof body?.token === "string" ? body.token.trim() : "";
  if (token.length < 20 || token.length > 200 || /\s/.test(token)) return json({ error: "That personal access token does not look complete." }, 400);
  const named = Array.isArray(body?.orgs) ? body.orgs.filter((org): org is string => typeof org === "string").map((org) => org.trim().replace(/^https:\/\/dev\.azure\.com\//i, "").replace(/\/.*$/, "")).filter(Boolean) : [];
  try {
    named.forEach(assertOrg);
    const get = adoTransport(token);
    const profile = await verifyToken(get);
    const candidates = [...new Set([...named, ...profile.orgs])];
    if (!candidates.length) return json({ error: "This token could not list your organizations. Type at least one organization name, for example Example-Team." }, 400);
    const checks = await discoverOrganizations(get, candidates);
    const orgs = checks.filter(check => check.state === "reachable").map(check => check.org);
    const refused = checks.filter(check => check.state === "denied").map(check => check.org);
    if (body?.add === true && visitor.ado) {
      // A second token only takes over organizations the current tokens cannot already read.
      const known = new Set((visitor.ado.checks ?? []).filter(check => check.state === "reachable").map(check => check.org));
      const fresh = orgs.filter(org => !known.has(org));
      if (!fresh.length) return json({ error: orgs.length ? "Your current token already reads every organization this token can reach." : "This token cannot read any project. Create it from an organization in the other tenant, with All accessible organizations." }, 400);
      await addAdoToken(visitor.account.id, { token, orgs: fresh, user: profile.user, checks: checks.filter(check => fresh.includes(check.org)) });
      auditConnection(visitor.account.id, "ado", "add-token");
      return json({ ok: true, user: profile.user, orgs: fresh, refused, checks });
    }
    await saveAdoKey(visitor.account.id, { token, orgs, user: profile.user, checks });
    auditConnection(visitor.account.id, "ado", "connect");
    return json({ ok: true, user: profile.user, orgs, refused, checks });
  } catch (error) {
    if (error instanceof AdoError) return json({ error: error.message }, error.status === 401 || error.status === 403 ? 401 : error.status === 400 ? 400 : 502);
    return json({ error: "Could not verify that token." }, 502);
  }
}

export async function DELETE(request: Request) {
  const visitor = await signedIn(request);
  const rejected = guardMutation(request, "connect-ado", visitor?.account.email); if (rejected) return rejected;
  if (!visitor) return json({ error: "Sign in again." }, 401);
  await clearAdoKey(visitor.account.id);
  auditConnection(visitor.account.id, "ado", "disconnect");
  return json({ ok: true });
}

/** Rediscover using the encrypted server-side token; no credential is returned. */
export async function PATCH(request: Request) {
  const visitor = await signedIn(request);
  const rejected = guardMutation(request, "connect-ado", visitor?.account.email); if (rejected) return rejected;
  if (!visitor?.ado) return json({ error: "Connect Azure DevOps first." }, 401);
  try {
    const get = adoTransport(visitor.ado.token);
    const profile = await verifyToken(get);
    const checks = await discoverOrganizations(get, [...new Set([...profile.orgs, ...visitor.ado.orgs, ...(visitor.ado.checks ?? []).map(check => check.org)])]);
    const orgs = checks.filter(check => check.state === "reachable").map(check => check.org);
    await saveAdoKey(visitor.account.id, { ...visitor.ado, orgs, checks });
    auditConnection(visitor.account.id, "ado", "rescan");
    return json({ orgs, checks });
  } catch { return json({ error: "Could not re-scan organizations. Check your token and try again." }, 502); }
}
