import { cookies } from "next/headers";
import { openSampleSession } from "@/lib/accounts";
import { loadDashboard } from "@/lib/dashboard";
import { SESSION_COOKIE, sessionCookieOptions } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function POST() {
  const sessionId = await openSampleSession();
  const jar = await cookies();
  jar.set(SESSION_COOKIE, sessionId, sessionCookieOptions());
  return Response.json(await loadDashboard({ mode: "sample" }), { headers: { "Cache-Control": "no-store" } });
}
