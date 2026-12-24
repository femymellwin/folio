import { guardMutation, auditConnection } from "@/lib/service-security";
import { cookies } from "next/headers";
import { findSession, saveJiraKey, clearJiraKey } from "@/lib/accounts";
import { loadDashboard } from "@/lib/dashboard";
import { loadDesk } from "@/lib/desk";
import { JiraRequestError, parseCredentials } from "@/lib/jira";
import { SESSION_COOKIE } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const visitor = await signedInAccount();
  const rejected = guardMutation(request, "connect-jira", visitor?.account.email); if (rejected) return rejected;
  if (!visitor) return json({ error: "Sign in before adding a key." }, 401);

  const body = (await request.json().catch(() => null)) as { site?: unknown; email?: unknown; token?: unknown } | null;
  if (!body) return json({ error: "Enter the site, the Jira email, and the API key." }, 400);

  try {
    const credentials = parseCredentials(body);
    await loadDashboard(credentials);
    await saveJiraKey(visitor.account.id, credentials);
    auditConnection(visitor.account.id, "jira", "connect");
    const dashboard = await loadDesk(visitor.account, credentials, visitor.ado, false, visitor.github);
    return json({
      account: { name: visitor.account.name, email: visitor.account.email },
      dashboard,
    });
  } catch (error) {
    if (error instanceof JiraRequestError) {
      const status = error.status === 401 || error.status === 403 ? 401 : 502;
      return json({ error: error.message }, status);
    }
    const message = error instanceof Error ? error.message : "Could not save that key.";
    return json({ error: message }, 400);
  }
}

export async function DELETE(request: Request) {
  const visitor = await signedInAccount();
  const rejected = guardMutation(request, "connect-jira", visitor?.account.email); if (rejected) return rejected;
  if (!visitor) return json({ error: "Sign in again." }, 401);
  await clearJiraKey(visitor.account.id);
  auditConnection(visitor.account.id, "jira", "disconnect");
  return json({ ok: true });
}

async function signedInAccount() {
  const jar = await cookies();
  const visitor = await findSession(jar.get(SESSION_COOKIE)?.value ?? "");
  if (!visitor || visitor.kind !== "account") return null;
  return visitor;
}

function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}
