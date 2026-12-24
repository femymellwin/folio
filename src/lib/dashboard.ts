import { loadLiveWork } from "./jira";
import { sampleDashboard } from "./sample";
import type { DashboardData, Session } from "./types";

export async function loadDashboard(session: Session,includeClosed=false): Promise<DashboardData> {
  if (session.mode === "sample") {const data=sampleDashboard();return includeClosed?data:{...data,shipped:[],library:[...new Map([...data.issues,...data.waiting,...data.watching].filter(item=>item.statusCategory!=="done").map(item=>[item.key,item])).values()]};}
  const work = await loadLiveWork(session,includeClosed);
  return {
    mode: "live",
    site: session.site,
    email: session.email,
    fetchedAt: new Date().toISOString(),
    user: work.user,
    issues: work.issues,
    waiting: work.waiting,
    watching: work.watching,
    shipped: work.shipped,
    library: work.library,
    libraryTotal: work.libraryTotal,
  };
}
