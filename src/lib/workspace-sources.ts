import type {DashboardData,SourceId} from "./types";
import {SOURCE_IDS,connectedSources,matchesSource,type SourceFilter} from "./sources.ts";

/** Null follows connected providers. An explicit selection is a saved workspace choice. */
export type WorkspaceSources=SourceId[]|null;
export function parseWorkspaceSources(value:unknown):WorkspaceSources{
  if(value===null)return null;
  if(!Array.isArray(value)||!value.length||value.length>3||value.some(id=>!SOURCE_IDS.includes(id))||new Set(value).size!==value.length)throw new Error("Choose at least one workspace source: Jira, Azure DevOps or GitHub.");
  return SOURCE_IDS.filter(id=>value.includes(id));
}
export function workspaceSourceIds(config:WorkspaceSources|undefined,connected:SourceId[]):SourceId[]{return config?.length?[...config]:connected.length?SOURCE_IDS.filter(id=>connected.includes(id)):[...SOURCE_IDS];}
export function workspaceSourceEnabled(config:WorkspaceSources|undefined,source:SourceId){return !config?.length||config.includes(source);}
export function configuredSource(source:SourceFilter,enabled:SourceId[]):SourceFilter{return enabled.length===1?enabled[0]:source==="all"||enabled.includes(source)?source:"all";}
export function workspaceProviders<J,A,G>(config:WorkspaceSources|undefined,providers:{jira:J|null;ado:A|null;github:G|null}){
  const connected=SOURCE_IDS.filter(id=>!!providers[id]),configured=workspaceSourceIds(config,connected);
  return {connected,configured,jira:configured.includes("jira")?providers.jira:null,ado:configured.includes("ado")?providers.ado:null,github:configured.includes("github")?providers.github:null};
}
/** Remove disabled providers from data and chrome without destroying their saved connections. */
export function workspaceDashboard(data:DashboardData,configured:SourceId[]):DashboardData{
  const connected=data.sources?.connected??connectedSources(data),allowed=(item:DashboardData["issues"][number])=>configured.includes(item.source??"jira");
  const library=data.library.filter(allowed),old=data.sources;
  return {...data,site:configured.includes("jira")?data.site:"",issues:data.issues.filter(allowed),waiting:data.waiting.filter(allowed),watching:data.watching.filter(allowed),shipped:data.shipped.filter(allowed),library,libraryTotal:library.length,sources:{...old,jira:configured.includes("jira")&&connected.includes("jira"),ado:configured.includes("ado")&&connected.includes("ado"),github:configured.includes("github")&&connected.includes("github"),configured:[...configured],connected:[...connected],adoOrgs:configured.includes("ado")?old?.adoOrgs??[]:[],adoChecks:configured.includes("ado")?old?.adoChecks:undefined,adoError:configured.includes("ado")?old?.adoError:undefined,jiraError:configured.includes("jira")?old?.jiraError:undefined,githubError:configured.includes("github")?old?.githubError:undefined,githubOrg:configured.includes("github")?old?.githubOrg:undefined,githubOrgs:configured.includes("github")?old?.githubOrgs:undefined,githubUser:configured.includes("github")?old?.githubUser:undefined,status:old?.status?.filter(entry=>configured.includes(entry.source))}};
}
/** A provider cache remains provider-only; combining a desk must never mutate its snapshots. */
export function copyJiraSnapshot(data:DashboardData):DashboardData{
  const jira=(items:DashboardData["issues"])=>items.filter(item=>matchesSource(item,"jira"));
  return {...data,libraryTotal:data.sources?.ado||data.sources?.github?jira(data.library).length:data.libraryTotal,issues:jira(data.issues),waiting:jira(data.waiting),watching:jira(data.watching),shipped:jira(data.shipped),library:jira(data.library)};
}
