import { guardMutation } from "@/lib/service-security";
import { cookies } from "next/headers";
import { AccountError, loginAccount } from "@/lib/accounts";
import { loadDesk } from "@/lib/desk";
import { JiraRequestError } from "@/lib/jira";
import { SESSION_COOKIE, sessionCookieOptions } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { email?: unknown; password?: unknown } | null;
  const limited = guardMutation(request, "login", typeof body?.email === "string" ? body.email : "");
  if (limited) return limited;
  const email = body?.email;
  const password = body?.password;
  if (typeof email !== "string" || typeof password !== "string" || password.length > 200) {
    return json({ error: "Enter your email and password." }, 400);
  }
  try {
    const signedIn = await loginAccount({ email, password });
    const jar = await cookies();
    jar.set(SESSION_COOKIE, signedIn.sessionId, sessionCookieOptions());
    const account = { name: signedIn.account.name, email: signedIn.account.email };
    if (!signedIn.jira && !signedIn.ado && !signedIn.github) return json({ account, needsKey: true });
    try {
      const dashboard = await loadDesk(signedIn.account, signedIn.jira, signedIn.ado, false, signedIn.github);
      return json({ account, dashboard });
    } catch (error) {
      const auth = error instanceof JiraRequestError && (error.status === 401 || error.status === 403);
      const message = error instanceof Error ? error.message : "Could not load your Jira work.";
      if (auth) return json({ account, needsKey: true, error: message });
      return json({ account, unavailable: true, error: message });
    }
  } catch (error) {
    const message = error instanceof AccountError ? error.message : "Could not sign in.";
    return json({ error: message }, 400);
  }
}

function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}
