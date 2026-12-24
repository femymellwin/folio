"use client";

import {workspaceDashboard,configuredSource} from "@/lib/workspace-sources";
import {WorkspaceSourceSettings,useWorkspaceSources} from "./workspace-source-settings";
import {SourceIcon} from "./source-icon";
import {UiIcon} from "./ui-icon";
import {ProfilePanel} from "./profile-panel";
import {useWorkspaceProfile} from "./use-workspace-profile";
import {ProcessingIndicator} from "./processing-indicator";
import {ROLE_DETAILS,defaultWorkspaceProfile,type DashboardContext,type WorkspaceProfile} from "@/lib/workspace-profile";
import { GitHubWorkspace } from "./github-workspace";
import { NotificationCenter } from "./notification-center";
import { personalOpenItems } from "@/lib/personal-focus";
import type { GitHubIssueState } from "@/lib/github";
import { useGitHubIssues } from "./use-github-issues";
import { WorkspaceNavigation } from "./workspace-navigation";
import { AppearanceSettings } from "./appearance-settings";
import { en } from "@/lib/i18n/en";
import { useEffect, useMemo, useRef, useState } from "react";
import { SyncDashboard } from "./sync-dashboard";
import { PageHeading } from "./page-ui";
import { Brand } from "./brand";
import { WorkspaceExplorer } from "./workspace-explorer";
import { WORKSPACE_VIEWS, type WorkspaceView } from "@/lib/workspace-model";
import { ReadingDesk } from "./reading-desk";
import type { DashboardData, WorkItem } from "@/lib/types";
import { viewForSource, visibleNavigation, type AppView } from "@/lib/navigation";
import { AdoWorkspace } from "./ado-workspace";
import { ConnectionsPanel, SignInNotice } from "./connections";
import { CommandSearch } from "./command-search";
import { OverviewExperience } from "./overview-experience";
import { IssueDrawer } from "./issue-drawer";
import { connectedSources, sourceLabel, sourceIdentity, filterDashboard, type SourceFilter } from "@/lib/sources";
import { useGlobalSource } from "./use-global-source";
import { GlobalSourcePicker } from "./global-source-picker";

const EMPTY_WORK:WorkItem[]=[];
export function DashboardView({ data:rawData, accountName,accountEmail, refreshing, error, onRefresh, onSignOut, initialSource = "all",initialProfile,onWorkspaceChanged }: {
  accountEmail?:string;
  data: DashboardData; accountName: string | null; refreshing: boolean; error: string | null;
  initialSource?: SourceFilter;
  initialProfile?:WorkspaceProfile|null;
  onWorkspaceChanged?:()=>void;
  onRefresh: () => void; onSignOut: () => void; onChangeKey?: () => void;
}) {
  const sourceSettings=useWorkspaceSources(rawData,accountEmail);
  const data=useMemo(()=>workspaceDashboard(rawData,sourceSettings.configured),[rawData,sourceSettings.configured]);
  const [sourcesOpen,setSourcesOpen]=useState(false);
  const [requestedView, setView] = useState<AppView>("overview");
  const [reportSource, setReportSource] = useState<"synced" | "live">("synced");
  const [mobileNav, setMobileNav] = useState(false);
  const [projectTarget, setProjectTarget] = useState("");
  const sidebar = useRef<HTMLElement | null>(null);
  const menuTrigger = useRef<HTMLButtonElement | null>(null);
  const [picked, setPicked] = useState<WorkItem | null>(null);
  const now = useMemo(() => new Date(data.fetchedAt), [data.fetchedAt]);
  const person = accountName ?? data.user.displayName;
  const profileState=useWorkspaceProfile(JSON.stringify([rawData.mode,accountEmail??rawData.email]),data.mode==="sample",initialProfile);
  const [profileOpen,setProfileOpen]=useState(false),[pendingContext,setPendingContext]=useState<DashboardContext|null>(null);
  function openProfile(){setPendingContext(null);setProfileOpen(true);}
  function pinContext(context:DashboardContext){setPendingContext(context);setProfileOpen(true);}

  const hasJira = data.sources?.jira ?? true;
  const hasAdo = data.sources?.ado ?? false;
  const hasGitHub = !!data.sources?.github;
  const [selectedSource, setSource] = useGlobalSource(initialSource);
  const source=configuredSource(selectedSource,sourceSettings.configured);
  const profile=profileState.profile?.context&&!sourceSettings.configured.includes(profileState.profile.context.source)?{...profileState.profile,context:null}:profileState.profile;
  useEffect(()=>{if(selectedSource!==source)setSource(source);},[selectedSource,source,setSource]);
  const [githubOrg,setGitHubOrg]=useState(data.sources?.githubOrg??"all"),[githubRevision,setGitHubRevision]=useState(0),[githubIssueState,setGitHubIssueState]=useState<GitHubIssueState>("open"),[githubLimit,setGitHubLimit]=useState(1);
  const githubOrgs=data.sources?.githubOrgs??(data.sources?.githubOrg?[data.sources.githubOrg]:[]);
  const activeGitHubOrg=githubOrg==="all"||githubOrgs.includes(githubOrg)?githubOrg:"all";
  const NAVIGATION = visibleNavigation({jira:hasJira,ado:hasAdo,github:hasGitHub,account:data.mode==="live"},source);
  const candidateView=viewForSource(requestedView,source);
  const view=NAVIGATION.some(item=>item.id===candidateView)?candidateView:"overview";
  const githubIssues=useGitHubIssues(view==="github-issues"&&hasGitHub&&(source==="all"||source==="github")?(activeGitHubOrg==="all"?githubOrgs:[activeGitHubOrg]):[],githubRevision,githubIssueState,githubLimit);
  const scopedData = useMemo(() => workspaceDashboard(data,source==="all"?sourceSettings.configured:[source]), [data, source,sourceSettings.configured]);
  const personalItems=useMemo(()=>personalOpenItems(scopedData),[scopedData]);
  const discovered=hasGitHub&&(source==="all"||source==="github")?githubIssues.data?.issues??EMPTY_WORK:EMPTY_WORK;
  const searchableData=useMemo(()=>({...scopedData,library:[...new Map([...scopedData.library,...discovered].map(item=>[sourceIdentity(item),item])).values()]}),[scopedData,discovered]);
  const jiraData = useMemo(() => filterDashboard(data, "jira"), [data]);
  const personalOpenCount=useMemo(()=>personalOpenItems(scopedData).length,[scopedData]);
  const currentPage = NAVIGATION.find(item => item.id === view);
  const provider = currentPage?.needs === "jira" ? "jira" : currentPage?.needs === "ado" ? "ado" : currentPage?.needs === "github" ? "github" : view === "connections" ? "settings" : source === "all" ? "both" : source;
  useEffect(() => {
    if (!mobileNav) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    sidebar.current?.querySelector<HTMLButtonElement>('button[aria-current="page"]')?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if(document.querySelector("dialog[open]"))return;
      if (event.key === "Escape") { event.preventDefault(); setMobileNav(false); requestAnimationFrame(() => menuTrigger.current?.focus({ preventScroll: true })); }
      if (event.key === "Tab") {
        const buttons = Array.from(sidebar.current?.querySelectorAll<HTMLElement>('button:not([disabled]), a[href]') ?? []).filter((item) => item.getClientRects().length);
        const first = buttons[0], last = buttons.at(-1);
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus({ preventScroll: true }); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus({ preventScroll: true }); }
      }
    };
    const desktop = window.matchMedia("(min-width: 901px)");
    const onDesktop = () => { if (desktop.matches) setMobileNav(false); };
    desktop.addEventListener("change", onDesktop);
    window.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = previousOverflow; desktop.removeEventListener("change", onDesktop); window.removeEventListener("keydown", onKey); };
  }, [mobileNav]);
  function navigate(next: AppView) {
    if(next==="github-issues"&&view!=="github-issues"){setGitHubIssueState("open");setGitHubLimit(1);}
    setView(viewForSource(next,source));setProjectTarget("");setPicked(null);setMobileNav(false);
    window.scrollTo({ top: 0, behavior: "instant" });
  }
  function switchSource(next: SourceFilter) {
    setSource(next);setPicked(null);setProjectTarget("");
    if(next==="github"&&source!=="github"){
      setView("overview");window.scrollTo({top:0,behavior:"instant"});return;
    }
    if (viewForSource(view, next) !== view) {
      setView("overview");window.scrollTo({ top: 0, behavior: "instant" });
    }
  }
  function refreshWorkspace(){
    onRefresh();
    if(view==="github-issues")setGitHubRevision(value=>value+1);
  }
  const reportMode=<div className="report-source-control" role="group" aria-label="Report data mode"><button type="button" aria-pressed={reportSource==="synced"} onClick={()=>setReportSource("synced")}>Synced data</button><button type="button" aria-pressed={reportSource==="live"} onClick={()=>setReportSource("live")}>Live query</button></div>;
  return <div className={"app-shell console-workspace" + (mobileNav ? " nav-open" : "")} data-provider={provider}>
    <a href="#main-content" className="skip-link">{en.ui["Skip to content"]}</a>
    {mobileNav && <button type="button" aria-label={en.ui["Close navigation"]} className="nav-scrim" onClick={() => setMobileNav(false)} />}
    <aside ref={sidebar} className="app-sidebar" aria-label={en.ui["Workspace sidebar"]} role={mobileNav ? "dialog" : undefined} aria-modal={mobileNav ? true : undefined}>
      <div className="sidebar-brand"><button type="button" onClick={() => { setMobileNav(false); requestAnimationFrame(() => menuTrigger.current?.focus({ preventScroll: true })); }} className="mobile-menu-close" aria-label={en.ui["Close navigation"]}>{en.ui["×"]}</button><Brand /><span className="brand-edition">{en.ui["WORKSPACE"]}</span></div>
      <button type="button" className="workspace-switch" onClick={()=>{setMobileNav(false);setSourcesOpen(true);}} aria-haspopup="dialog" aria-expanded={sourcesOpen} title="Configure workspace sources"><span className="workspace-avatar">{source!=="all"?<SourceIcon source={source} size={21}/>:<UiIcon name="layers" size={21}/>}</span><span><strong>{source==="all"?"My workspace":sourceLabel(source)+" workspace"}</strong><small>{source==="all"?sourceSettings.configured.length+" sources enabled":"Focused workspace"} · Configure</small></span><UiIcon name="settings" size={16}/></button>
      <WorkspaceNavigation items={NAVIGATION} view={view} onNavigate={navigate} personalCount={personalOpenCount} githubCount={githubIssues.data?.issues.length??0} githubLoading={githubIssues.loading}/>
      <div className="sidebar-utilities"><button type="button" className="workspace-sources-link" onClick={()=>{setMobileNav(false);setSourcesOpen(true);}}><UiIcon name="layers" size={17}/>Workspace sources</button><AppearanceSettings/><span className="read-only-indicator" title={en.readOnly.description}><svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true"><rect x="4.5" y="8.5" width="11" height="8" rx="2"/><path d="M7 8.5V6a3 3 0 0 1 6 0v2.5"/></svg>Read-only workspace</span></div>
      <div className="sidebar-account"><span className="account-avatar">{person.slice(0, 1).toUpperCase()}</span><div><strong>{person}</strong><button type="button" onClick={onSignOut}>{data.mode === "sample" ? "Exit sample workspace" : "Sign out"}</button></div></div>
    </aside>
    <main className="app-main" id="main-content" inert={mobileNav}>
      <header className="workspace-header">
        <div className="header-location"><button ref={menuTrigger} type="button" className="mobile-menu-button icon-button" onClick={() => setMobileNav((value) => !value)} aria-expanded={mobileNav} aria-label={en.ui["Toggle navigation"]}>{en.ui["☰"]}</button><GlobalSourcePicker data={data} value={source} onChange={switchSource} onRefresh={refreshWorkspace} onConnections={() => navigate("connections")} refreshing={refreshing} error={error}/><span className="breadcrumb-divider">/</span><strong className="header-page-title">{currentPage?.label}</strong></div>
        <div className="header-actions"><CommandSearch data={searchableData} source={source} onNavigate={navigate} onIssue={setPicked} /><NotificationCenter scope={JSON.stringify([rawData.mode,accountEmail??rawData.email,sourceSettings.configured,source])} personal={personalItems} discovered={discovered} batch={activeGitHubOrg+":"+githubIssueState+":"+githubRevision+":"+githubLimit} site={data.site} checkedAt={data.fetchedAt} onOpen={setPicked} onFocus={()=>navigate("overview")}/><button type="button" onClick={refreshWorkspace} disabled={refreshing} className="refresh-button" aria-label={refreshing ? "Refreshing workspace" : "Refresh workspace"} title={en.ui["Refresh workspace"]}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M20 7a9 9 0 0 0-15-2L2 8M2 2v6h6M4 17a9 9 0 0 0 15 2l3-3m0 6v-6h-6" /></svg><span>{refreshing ? <ProcessingIndicator compact>Refreshing…</ProcessingIndicator> : "Refresh"}</span></button><button type="button" className="profile-trigger" onClick={openProfile} aria-haspopup="dialog" aria-expanded={profileOpen} title="Choose your workspace role"><span className="header-avatar">{person.slice(0, 1).toUpperCase()}</span><span>{profileState.profile?ROLE_DETAILS[profileState.profile.role].label:"Choose profile"}</span><svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg></button></div>
      </header>
      <div className="dashboard-content">
        <SignInNotice />
        {data.mode === "sample" && <div className="demo-banner"><span><span className="demo-dot" />{en.ui["You’re exploring a sample workspace"]}</span><button type="button" onClick={onSignOut}>{en.ui["Connect your Jira "]}<span>{en.ui["↗"]}</span></button></div>}

        {source!=="all"&&!connectedSources(data).includes(source)&&view!=="connections" ? <div className="clean-page"><PageHeading title={sourceLabel(source)+" is not connected"} description="Your source selection is saved. Connect it here, or update Workspace sources."/><button type="button" className="primary-button" onClick={()=>navigate("connections")}>Manage connections</button></div> : view === "github-projects"||view === "github-issues" ? <GitHubWorkspace key={view==="github-projects"?"projects":"issues"} data={searchableData} onPinContext={pinContext} onOpen={setPicked} mode={view==="github-projects"?"projects":"issues"} organization={activeGitHubOrg} onOrganizationChange={org=>{setGitHubOrg(org);setGitHubLimit(1);}} issueState={githubIssueState} onIssueStateChange={state=>{setGitHubIssueState(state);setGitHubLimit(1);}} onLoadMoreIssues={()=>setGitHubLimit(value=>value+1)} onLoadAllIssues={()=>setGitHubLimit(5000)} issueRead={githubIssues} refreshRevision={githubRevision} onRefreshIssues={()=>setGitHubRevision(value=>value+1)}/> : view === "connections" ? <ConnectionsPanel email={data.email} configured={sourceSettings.configured} onConfigure={()=>setSourcesOpen(true)} onChanged={onRefresh} /> : view === "ado-sprint" || view === "ado-tree" ? <AdoWorkspace key={view} data={scopedData} tab={view === "ado-sprint" ? "sprint" : "tree"} onPinContext={pinContext} onOpen={setPicked} /> : view === "overview" ? <OverviewExperience key={(profile?.role??"contributor")+JSON.stringify(profile?.context)} profile={profile} profileReady={profileState.ready} profileError={profileState.error} onProfile={openProfile} data={scopedData} source={source} onNavigate={navigate} onIssue={setPicked} onRefresh={onRefresh} refreshing={refreshing} onProject={(key) => { navigate("projects");setProjectTarget(key); }} /> : <>

          {view === "sync" || (view === "reports" && reportSource === "synced") ? <SyncDashboard headingActions={view==="reports"?reportMode:undefined} key={view} data={jiraData} mode={view === "reports" ? "reports" : "sync"} /> : WORKSPACE_VIEWS.includes(view as WorkspaceView) ? <WorkspaceExplorer headingActions={view==="reports"?reportMode:undefined} key={view + projectTarget} initialTarget={projectTarget} view={view as WorkspaceView} data={jiraData} onPinContext={pinContext} /> : <><PageHeading title={view === "saved" ? "Saved issues" : "My work"} description={view === "saved" ? "Issues saved on this browser for quick access." : "Your assigned, reported, and watched work."} actions={source==="github"&&<button type="button" className="ui-button" onClick={()=>navigate("github-issues")}>Browse organization issues →</button>} /><ReadingDesk key={view+":"+source} source={source} data={searchableData} now={now} initialShelf={view === "saved" ? "saved" : "recent"} /></>}
        </>}
        <footer className="workspace-footer"><span>{en.ui["Folio "]}<span className="footer-dot">{en.ui["·"]}</span>{" Your work, clearly"}</span><details className="color-guide"><summary>{en.palette.title}</summary><div className="color-guide-panel"><p>{en.palette.explanation}</p><ul>{([['jira', en.palette.jira], ['ado', en.palette.ado], ['github', 'GitHub'], ['todo', en.palette.todo], ['active', en.palette.active], ['done', en.palette.done], ['danger', en.palette.danger]] as const).filter(([meaning])=>!["jira","ado","github"].includes(meaning)||sourceSettings.configured.includes(meaning as "jira"|"ado"|"github")&&(source==="all"||source===meaning)).map(([meaning,label]) => <li key={meaning} className={"meaning-" + meaning}><i aria-hidden="true" />{label}</li>)}</ul></div></details><span>{en.ui["Updated "]}{new Intl.DateTimeFormat("en", { hour: "numeric", minute: "2-digit", timeZone: "UTC" }).format(now)}{en.ui[" UTC"]}</span></footer>
      </div>
    </main>
    {sourcesOpen&&<WorkspaceSourceSettings sample={data.mode==="sample"} configured={sourceSettings.configured} connected={sourceSettings.connected} saving={sourceSettings.saving} error={sourceSettings.error} onClose={()=>setSourcesOpen(false)} onSave={async next=>{await sourceSettings.save(next);setSource(configuredSource(source,next));setView("overview");setPicked(null);setProjectTarget("");(onWorkspaceChanged??onRefresh)();}}/>}
    {profileOpen&&<ProfilePanel key={JSON.stringify(pendingContext)} name={person} profile={pendingContext?{...(profileState.profile??defaultWorkspaceProfile()),context:pendingContext}:profileState.profile} saving={profileState.saving} error={profileState.error} onClose={()=>{setProfileOpen(false);setPendingContext(null);}} onSave={async next=>{await profileState.save(next);if(pendingContext)navigate("overview");}}/>}
    {picked && <IssueDrawer key={picked.key} item={picked} data={data} onClose={() => setPicked(null)} />}
  </div>;
}
