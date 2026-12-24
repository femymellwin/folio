import { cookies } from "next/headers";
import { endSession } from "@/lib/accounts";
import { SESSION_COOKIE } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function DELETE() {
  const jar = await cookies();
  const sessionId = jar.get(SESSION_COOKIE)?.value;
  if (sessionId) await endSession(sessionId);
  jar.delete(SESSION_COOKIE);
  return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
