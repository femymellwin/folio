import { cookies } from "next/headers";
import { HomeClient, type AccountCard } from "@/components/home-client";
import { accountPreferences,findSession } from "@/lib/accounts";
import { loadDashboard } from "@/lib/dashboard";
import { loadDesk } from "@/lib/desk";
import { JiraRequestError } from "@/lib/jira";
import { SESSION_COOKIE } from "@/lib/session";
import type { DashboardData } from "@/lib/types";
import { SOURCE_COOKIE, sourceFromValue } from "@/lib/source-links";

export const dynamic = "force-dynamic";

export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query=await searchParams;
  const jar=await cookies();
  const initialSource=sourceFromValue(query.source??jar.get(SOURCE_COOKIE)?.value);
  const visitor = await findSession(jar.get(SESSION_COOKIE)?.value ?? "");
  if (!visitor) return <HomeClient view="login" account={null} initial={null} initialSource={initialSource} />;

  if (visitor.kind === "sample") {
    const initial = await loadDashboard({ mode: "sample" });
    return <HomeClient view="desk" account={null} initial={initial} initialSource={initialSource} initialProfile={null} />;
  }

  const account: AccountCard = { name: visitor.account.name, email: visitor.account.email,workspaceSources:visitor.account.workspaceSources };
  if (!visitor.jira && !visitor.ado && !visitor.github) return <HomeClient view="key" account={account} initial={null} initialSource={initialSource} />;

  let initial: DashboardData | null = null;
  let initialError: string | null = null;
  let auth = false;
  try {
    initial = await loadDesk(visitor.account, visitor.jira, visitor.ado, false, visitor.github);
  } catch (error) {
    auth = error instanceof JiraRequestError && (error.status === 401 || error.status === 403);
    initialError = error instanceof Error ? error.message : "Could not load your Jira work.";
  }

  if (initial) return <HomeClient view="desk" account={account} initial={initial} initialSource={initialSource} initialProfile={(await accountPreferences(visitor.account.id)).profile} />;
  if (auth) return <HomeClient view="key" account={account} initial={null} initialError={initialError} initialSource={initialSource} />;
  return <HomeClient view="down" account={account} initial={null} initialError={initialError} initialSource={initialSource} />;
}
