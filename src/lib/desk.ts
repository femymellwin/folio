import {copyJiraSnapshot,workspaceProviders} from "./workspace-sources.ts";
import { githubConnections, type GitHubKey } from "./github.ts";
import { githubPersonal } from "./github-cache.ts";
import type { AdoKey, JiraKey, PublicAccount } from "./accounts";
import { cachedMyItems } from "./ado-cache.ts";
import { mapConcurrent } from "./ado-discovery.ts";
import { transportFor, myItems, orgTags } from "./ado.ts";
import { loadDashboard } from "./dashboard";
import { cachedJiraDashboard } from "./jira-cache.ts";
import { sourceFailure } from "./source-health.ts";
import type { DashboardData, WorkItem } from "./types";

/** One desk for the signed-in person: Jira, Azure DevOps, or both. */
export async function loadDesk(account: PublicAccount, jira: JiraKey | null, ado: AdoKey | null, fresh = false, github:GitHubKey|null = null,includeClosed=false): Promise<DashboardData> {
  const selection=workspaceProviders(account.workspaceSources,{jira,ado,github});
  jira=selection.jira;ado=selection.ado;github=selection.github;
  const githubKeys=github?githubConnections(github):[];
  const githubRead=mapConcurrent(githubKeys,3,key=>githubPersonal(account.id,key,fresh,includeClosed));
  // Sources load concurrently; one provider's outage must not discard the other.
  const tags = orgTags(ado?.orgs ?? []);
  const adoRead = ado ? mapConcurrent(ado.orgs,4,org => cachedMyItems(account.id,org,tags.get(org)!,() => myItems(transportFor(ado,org),org,tags.get(org)!,includeClosed),Date.now(),fresh,includeClosed)) : Promise.resolve([]);
  let jiraFailure: ReturnType<typeof sourceFailure> | undefined;
  const personal = jira ? await cachedJiraDashboard(account.id,{mode:"live",...jira},() => loadDashboard({mode:"live",...jira},includeClosed),fresh,includeClosed).catch(error => { jiraFailure = sourceFailure(error,"Jira"); return null; }) : null;
  if (personal?.stale) jiraFailure = sourceFailure(personal.error,"Jira");
  const data: DashboardData = personal?.value?copyJiraSnapshot(personal.value):{
    mode: "live", site: jira?.site ?? "", email: account.email, fetchedAt: new Date().toISOString(), user: { displayName: account.name, accountId: null },
    issues: [], waiting: [], watching: [], shipped: [], library: [], libraryTotal: 0,
  };
  // Atlassian sign-in reads through api.atlassian.com; links and labels use the real site.
  if (jira?.browse) data.site = jira.browse;
  data.sources = {configured:selection.configured,connected:selection.connected, github:!!github, githubOrg:github?.org, githubOrgs:githubKeys.map(key=>key.org), githubUser:github?.user, jira: !!jira, ado: !!ado, adoOrgs: ado?.orgs ?? [], adoChecks: ado?.checks?.map(({ org, state, projectCount, firstProject }) => ({ org, state, projectCount, firstProject })), ...(jiraFailure ? { jiraError:jiraFailure.message } : {}) };
  const jiraItems = [...new Map([...data.issues, ...data.shipped, ...data.waiting, ...data.watching, ...data.library].map(item => [item.key, item])).values()];
  data.sources.status = jira ? [{ source:"jira", name:jira.site, count:jiraItems.length, fetchedAt:personal?.fetchedAt ?? null, health:!personal ? "error" : personal.stale ? "stale" : jiraItems.length ? "healthy" : "empty", ...jiraFailure }] : [];
  const results = await adoRead;
  data.fetchedAt = new Date().toISOString();
  const githubResults=await githubRead;
  for(let index=0;index<githubResults.length;index++){
    const result=githubResults[index],key=githubKeys[index];
    const read=result.status==="fulfilled"?result.value:null;
    const failure=result.status==="rejected"?sourceFailure(result.reason,"GitHub"):read?.stale?sourceFailure(read.error,"GitHub"):undefined;
    if(read){const snapshot=read.value;data.issues.push(...snapshot.issues);data.waiting.push(...snapshot.waiting);data.watching.push(...snapshot.watching);data.shipped.push(...snapshot.shipped);data.library.push(...snapshot.library);data.libraryTotal+=snapshot.library.length;}
    data.sources.status.push({source:"github",name:key.org,count:read?.value.library.length??0,fetchedAt:read?.fetchedAt??null,health:!read?"error":read.stale?"stale":read.value.library.length?"healthy":"empty",...failure});
  }
  const githubErrors=data.sources.status.filter(entry=>entry.source==="github"&&entry.message);
  if(githubErrors.length)data.sources.githubError=githubErrors.map(entry=>entry.name+": "+entry.message).join(" · ");
  if (!ado) return data;
  const items: WorkItem[] = results.flatMap((result) => result.status === "fulfilled" ? result.value.items : []);
  data.sources.status.push(...results.map((result,index) => ({ source:"ado" as const, name:ado.orgs[index], count:result.status === "fulfilled" ? result.value.items.length : 0, fetchedAt:result.status === "fulfilled" ? result.value.fetchedAt : null, health:result.status === "rejected" ? "error" as const : result.value.stale ? "stale" as const : result.value.items.length ? "healthy" as const : "empty" as const, firstProject:ado.checks?.find(check => check.org === ado.orgs[index])?.firstProject, ...(result.status === "rejected" ? sourceFailure(result.reason,"Azure DevOps") : result.value.stale ? sourceFailure(result.value.error,"Azure DevOps") : {}) })));
  const failed = data.sources.status.filter(entry => entry.source === "ado" && entry.message);
  if (failed.length) data.sources.adoError = failed.map(entry => `${entry.name}: ${entry.message}`).join(" · ");

  const cutoff = Date.now() - 14 * 86_400_000;
  data.issues.push(...items.filter((item) => item.statusCategory !== "done"));
  data.shipped.push(...items.filter((item) => item.statusCategory === "done" && Date.parse(item.resolved ?? item.updated) >= cutoff));
  data.library.push(...items.filter((item) => item.statusCategory !== "done"));
  data.libraryTotal += items.filter((item) => item.statusCategory !== "done").length;
  return data;
}
