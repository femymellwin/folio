"use client";
import type {DashboardContext} from "@/lib/workspace-profile";
import {ProcessingIndicator} from "./processing-indicator";
import type { SprintAnalytics } from "@/lib/sprint-analytics";
import { adoTargetUrl } from "@/lib/external-links";
import { TargetLink } from "./target-link";
import { useEffect, useMemo, useState } from "react";
import type { DashboardData, WorkItem } from "@/lib/types";
import type { Iteration, SprintView } from "@/lib/ado";
import { PageHeading, PageNotes, EmptyResults } from "./page-ui";
import { HierarchyTree } from "./hierarchy-tree";
import { SprintWorkspace } from "./sprint-workspace";
import { UiIcon } from "./ui-icon";

type Pick = { org: string; project: string; team: string; iteration: string };
type Named = { id: string; name: string };

function useAdo<T>(params: Record<string, string> | null, revision:number|string = 0) {
  const [state, setState] = useState<{ key: string; revision:number|string; data: T | null; error: string }>({ key: "", revision:-1, data: null, error: "" });
  const key = params ? new URLSearchParams(params).toString() : "";
  useEffect(() => {
    if (!key) return;
    const abort = new AbortController();
    fetch("/api/ado?" + key, { signal: abort.signal }).then(async (response) => {
      const body = await response.json();
      if (!response.ok) throw Object.assign(new Error(body.error ?? "Could not load Azure DevOps."),{status:response.status});
      if (!abort.signal.aborted) setState({ key, revision, data: body as T, error: "" });
    }).catch((cause) => { if (!abort.signal.aborted) setState(previous=>({ key, revision, data:previous.key===key&&![401,403].includes(cause?.status)?previous.data:null, error: cause instanceof Error ? cause.message : "Could not load Azure DevOps." })); });
    return () => abort.abort();
  }, [key, revision]);
  const fresh = state.key === key;
  return { data: fresh ? state.data : null, error: fresh ? state.error : "", loading: !!key && (!fresh || state.revision!==revision) };
}

const fmtDate = (value: string | null) => value ? new Date(value).toLocaleDateString("en", { day: "numeric", month: "short", timeZone: "UTC" }) : "";

export function AdoWorkspace({ data, tab, onOpen, onPinContext }: { data: DashboardData; tab: "sprint" | "tree"; onOpen: (item: WorkItem) => void; onPinContext?:(context:DashboardContext)=>void }) {
  const checks = data.sources?.adoChecks ?? [];
  const projectCount = (org: string) => checks.find((check) => check.org === org)?.projectCount;
  // Organizations with projects first, so the default pick always has something to show.
  const orgs = [...(data.sources?.adoOrgs ?? [])].sort((a, b) => Number((projectCount(b) ?? 1) > 0) - Number((projectCount(a) ?? 1) > 0));
  const usable = (org?: string) => !!org && orgs.includes(org) && projectCount(org) !== 0;
  const storeKey = "folio:ado:pick:" + data.email;
  const [pick, setPick] = useState<Pick>(() => {
    try { const saved = JSON.parse(localStorage.getItem(storeKey) ?? "{}") as Partial<Pick>; return { org: usable(saved.org) ? saved.org! : orgs[0] ?? "", project: saved.project ?? data.sources?.status?.find(entry => entry.source === "ado" && entry.name === (saved.org || orgs[0]))?.firstProject ?? "", team: saved.team ?? "", iteration: saved.iteration ?? "" }; }
    catch { return { org: orgs[0] ?? "", project: "", team: "", iteration: "" }; }
  });
  const [revision, setRevision] = useState(0);
  const [closed, setClosed] = useState(false);
  const [charts, setCharts] = useState(false);
  const [layout, setLayout] = useState<"board" | "list">("board");
  useEffect(() => { try { localStorage.setItem(storeKey, JSON.stringify(pick)); } catch { /* storage unavailable */ } }, [pick, storeKey]);

  const readRevision=revision+":"+data.fetchedAt;
  const projects = useAdo<{ projects: Named[] }>(pick.org ? { action: "projects", org: pick.org } : null);
  const teams = useAdo<{ teams: Named[] }>(pick.org && pick.project ? { action: "teams", org: pick.org, project: pick.project } : null);
  const iterations = useAdo<{ iterations: Iteration[] }>(pick.org && pick.project && pick.team ? { action: "iterations", org: pick.org, project: pick.project, team: pick.team } : null);

  // Fill sensible defaults as lists arrive: first project, the project's default team, the current sprint.
  const projectList = projects.data?.projects;
  const teamList = teams.data?.teams;
  const iterationList = iterations.data?.iterations;
  useEffect(() => {
    if (projectList && !projectList.some((project) => project.name === pick.project)) setPick((current) => ({ ...current, project: projectList[0]?.name ?? "", team: "", iteration: "" }));
  }, [projectList, pick.project]);
  useEffect(() => {
    if (teamList && !teamList.some((team) => team.name === pick.team)) setPick((current) => ({ ...current, team: (teamList.find((team) => team.name === current.project + " Team") ?? teamList[0])?.name ?? "", iteration: "" }));
  }, [teamList, pick.team]);
  useEffect(() => {
    if (iterationList && !iterationList.some((iteration) => iteration.id === pick.iteration)) {
      const current = iterationList.find((iteration) => iteration.timeFrame === "current") ?? iterationList.filter((iteration) => iteration.timeFrame === "past").at(-1) ?? iterationList[0];
      setPick((value) => ({ ...value, iteration: current?.id ?? "" }));
    }
  }, [iterationList, pick.iteration]);

  const ready = pick.org && pick.project && pick.team;
  const sprint = useAdo<SprintView>(tab === "sprint" && ready && pick.iteration && iterationList?.some((iteration) => iteration.id === pick.iteration) ? { action: "sprint", org: pick.org, project: pick.project, team: pick.team, iteration: pick.iteration } : null, readRevision);
  const tree = useAdo<{ items: WorkItem[]; truncated: boolean }>(tab === "tree" && pick.org && pick.project && teamList ? { action: "tree", org: pick.org, project: pick.project, team: pick.team, closed: closed ? "1" : "0" } : null, readRevision);
  const analytics = useAdo<SprintAnalytics>(charts && tab === "sprint" && sprint.data ? { action: "analytics", org: pick.org, project: pick.project, team: pick.team, iteration: pick.iteration } : null, readRevision);
  const now = useMemo(() => new Date(), [revision,data.fetchedAt]); // eslint-disable-line react-hooks/exhaustive-deps

  const select = (label: string, value: string, options: { value: string; label: string }[], onChange: (value: string) => void, loading: boolean) =>
    <label className="sprint-scope-field"><span>{label}</span><select className="ui-input" value={value} disabled={loading || !options.length} onChange={event=>onChange(event.target.value)}>{!options.length&&<option value="">{loading?"Loading…":"Not available"}</option>}{options.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}</select></label>;
  const pickerError = projects.error || teams.error || iterations.error;
  const destination=sprint.data?`https://dev.azure.com/${encodeURIComponent(pick.org)}/${encodeURIComponent(pick.project)}/_sprints/taskboard/${encodeURIComponent(pick.team)}/${sprint.data.iteration.path.split("\\").map(encodeURIComponent).join("/")}`:adoTargetUrl(pick.org,pick.project);
  return <div className="clean-page professional-sprint-page">
    <PageHeading eyebrow="Azure DevOps" title={tab==="sprint"?"Sprint & board":"Backlog tree"} description={tab==="sprint"?"A clear view of delivery, ownership and the work ahead.":"Explore your project hierarchy and the work behind each milestone."} details={<><PageNotes points={tab==="sprint"?["Choose a project, team and sprint. Daily scrum counts all open ticket types once; completed work is available when requested.","Select a person to review their tickets. Team capacity and delivery history have separate tabs."]:["Choose a project and team to explore the hierarchy. Closed work is excluded unless you request it."]}/><TargetLink href={destination} source="ado"/></>} actions={<>{tab==="sprint"&&sprint.data&&onPinContext&&<button type="button" className="ui-button" onClick={()=>onPinContext({source:"ado",...pick,name:pick.project+" · "+sprint.data!.iteration.name})}><UiIcon name="people" size={16}/>Use on dashboard</button>}<button type="button" className="ui-button" onClick={()=>setRevision(value=>value+1)} disabled={sprint.loading||projects.loading}><UiIcon name="refresh"/>Refresh</button>{destination&&<a className="primary-button" href={destination} title={destination} target="_blank" rel="noopener noreferrer">Open in Azure DevOps<UiIcon name="external" size={16}/></a>}</>}/>
    {!orgs.length?<EmptyResults title="No Azure DevOps organizations" description="Connect Azure DevOps from Connections to use this page."/>:<>
      <section className="sprint-scope" aria-label="Sprint scope">
        {select("Organization",pick.org,orgs.map(org=>({value:org,label:org})),org=>setPick({org,project:"",team:"",iteration:""}),false)}
        {select("Project",pick.project,(projectList??[]).map(project=>({value:project.name,label:project.name})),project=>setPick(value=>({...value,project,team:"",iteration:""})),projects.loading)}
        {select("Team",pick.team,(teamList??[]).map(team=>({value:team.name,label:team.name})),team=>setPick(value=>({...value,team,iteration:""})),teams.loading)}
        {tab==="sprint"?select("Sprint",pick.iteration,(iterationList??[]).map(iteration=>({value:iteration.id,label:iteration.name+(iteration.timeFrame==="current"?" · Current":"")+(iteration.start?" · "+fmtDate(iteration.start):"")})),iteration=>setPick(value=>({...value,iteration})),iterations.loading):<label className="sprint-scope-check"><input type="checkbox" checked={closed} onChange={event=>setClosed(event.target.checked)}/>Include closed work</label>}
      </section>
      {projectList&&!projectList.length&&!projects.loading?<p className="inline-message">No readable projects were returned for <b>{pick.org}</b>. Choose another organization or review your project access in Azure DevOps.</p>:pickerError&&<p role="alert" className="inline-error">{pickerError}</p>}
      {tab==="sprint"&&<SprintWorkspace key={JSON.stringify(pick)} view={sprint.data} loading={sprint.loading||iterations.loading||teams.loading} error={sprint.error} now={now} onOpen={onOpen} layout={layout} setLayout={setLayout} noSprints={!!iterationList&&!iterationList.length} history={analytics} historyRequested={charts} onLoadHistory={()=>{setCharts(true);if(charts)setRevision(value=>value+1);}}/>}
      {tab==="tree"&&(tree.loading&&!tree.data?<div className="sprint-loading" role="status"><ProcessingIndicator>Reading the project hierarchy…</ProcessingIndicator></div>:tree.error?<p role="alert" className="inline-error">{tree.error}</p>:tree.data&&(tree.data.items.length?<>{tree.data.truncated&&<p className="inline-message">Showing the 800 most recently changed items. Choose a team to narrow the scope.</p>}<HierarchyTree key={pick.org+pick.project+pick.team+closed} items={tree.data.items} now={now} onOpen={onOpen}/></>:<EmptyResults title="No work items in this scope" description="Choose another team or include closed work."/>))}
    </>}
  </div>;
}
