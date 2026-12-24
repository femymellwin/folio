import { cookies } from "next/headers";
import { findSession } from "@/lib/accounts";
import { loadDashboard } from "@/lib/dashboard";
import { loadDesk } from "@/lib/desk";
import { JiraRequestError } from "@/lib/jira";
import { SESSION_COOKIE } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const jar = await cookies();
  const visitor = await findSession(jar.get(SESSION_COOKIE)?.value ?? "");
  if (!visitor) return json({ error: "Sign in to see your desk." }, 401);
  if (visitor.kind === "sample") return json(await loadDashboard({ mode: "sample" },new URL(request.url).searchParams.get("closed")==="1"));
  if (!visitor.jira && !visitor.ado && !visitor.github) return json({ error: "Connect Jira, Azure DevOps or GitHub to open your desk.", needsKey: true }, 401);

  try {
    return json(await loadDesk(visitor.account, visitor.jira, visitor.ado, new URL(request.url).searchParams.get("fresh") === "1", visitor.github,new URL(request.url).searchParams.get("closed")==="1"));
  } catch (error) {
    if (error instanceof JiraRequestError && (error.status === 401 || error.status === 403)) {
      return json({ error: error.message, needsKey: true }, 401);
    }
    const message = error instanceof Error ? error.message : "Could not load your Jira work.";
    return json({ error: message }, 502);
  }
}

function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}
