"use client";

import type {SourceId} from "@/lib/types";
import type {WorkspaceSources} from "@/lib/workspace-sources";
import {SOURCE_IDS,sourceLabel} from "@/lib/sources";
import {SourceIcon} from "./source-icon";
import {WorkspaceSourceSettings} from "./workspace-source-settings";
import { GitHubConnectForm } from "./github-connect";
import { en } from "@/lib/i18n/en";
import { useState, type FormEvent } from "react";
import { Entrance } from "@/components/entrance";
import { firstName } from "@/lib/insights";
import { AdoConnectForm, SecurityNote, SignInButtons, SignInNotice } from "./connections";

type Props = {
  initialSources?:WorkspaceSources;
  name: string;
  email: string;
  error: string | null;
  pending: boolean;
  onSubmit: (input: { site: string; email: string; token: string }) => void;
  onSignOut: () => void;
};

export function KeyScreen({ name, email, error, pending, onSubmit, onSignOut,initialSources }: Props) {
  const [site, setSite] = useState("");
  const [jiraEmail, setJiraEmail] = useState(email);
  const [token, setToken] = useState("");
  const [showToken, setShowToken] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [system, setSystem] = useState<"jira" | "ado" | "github">("jira");
  const [configured,setConfigured]=useState<SourceId[]>(initialSources??SOURCE_IDS),[sourcesOpen,setSourcesOpen]=useState(false),[savingSources,setSavingSources]=useState(false),[sourceError,setSourceError]=useState("");
  const activeSystem=configured.includes(system)?system:configured[0];
  async function saveSources(value:SourceId[]){
    setSavingSources(true);setSourceError("");
    try{const response=await fetch("/api/preferences",{method:"PATCH",headers:{"Content-Type":"application/json","X-Folio-Action":"1"},body:JSON.stringify({workspaceSources:value})});const result=await response.json();if(!response.ok)throw new Error(result.error??"Could not save workspace sources.");setConfigured(value);if(!value.includes(system))setSystem(value[0]);}
    catch(cause){const message=cause instanceof Error?cause.message:"Could not save workspace sources.";setSourceError(message);throw new Error(message);}finally{setSavingSources(false);}
  }
  const message = localError ?? error;

  function submit(event: FormEvent) {
    event.preventDefault();
    const nextSite = site.trim();
    const nextEmail = jiraEmail.trim();
    const nextToken = token.trim();
    if (!nextSite || !nextEmail || !nextToken) {
      setLocalError("Enter the site, the Jira email, and the API key.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail)) {
      setLocalError("Enter the email on the Jira account.");
      return;
    }
    if (nextToken.length < 10) {
      setLocalError("That API key does not look complete.");
      return;
    }
    setLocalError(null);
    onSubmit({ site: nextSite, email: nextEmail, token: nextToken });
  }

  return (
    <Entrance
      eyebrow={`Signed in as ${email}`}
      title={
        <>
          {firstName(name)}{en.ui[", add"]}<br />{en.ui["the key to"]}<br />{en.ui["your work."]}</>
      }
      lede={configured.length===1?"Connect "+sourceLabel(configured[0])+" to open your focused workspace.":"Choose your workspace sources, then connect your account. Add or change sources any time."}
      aside={
        <button type="button" onClick={onSignOut} className="text-sm text-muted hover:text-ink">{en.ui["Sign out"]}</button>
      }
    >
      <SignInNotice />
      <div className="onboarding-source-setup"><span>{configured.length===1?sourceLabel(configured[0])+" workspace":configured.length+" workspace sources"}</span><button type="button" className="text-action" onClick={()=>setSourcesOpen(true)}>Choose workspace sources</button></div>
      {configured.length>1&&<div className="connect-switch" role="group" aria-label={en.ui["Choose what to connect"]}>{configured.map(id=><button key={id} type="button" aria-pressed={activeSystem===id} onClick={()=>setSystem(id)}><SourceIcon source={id} size={18}/>{sourceLabel(id)}</button>)}</div>}
      {sourcesOpen&&<WorkspaceSourceSettings configured={configured} connected={[]} saving={savingSources} error={sourceError} onSave={saveSources} onClose={()=>setSourcesOpen(false)}/>}
      {activeSystem === "github" ? <section className="entrance-github"><h2>GitHub Enterprise Cloud</h2><GitHubConnectForm onConnected={()=>window.location.reload()}/></section> : activeSystem === "ado" ? <div className="rounded-[32px] border border-line bg-card px-7 py-8 shadow-[0_40px_80px_-56px_rgba(28,25,21,0.85)] sm:px-9">
        <h2 className="font-display text-4xl font-medium tracking-tight">{en.ui["Azure DevOps"]}</h2>
        <p className="mt-2 mb-5 text-sm leading-relaxed text-muted">{en.ui["One personal access token covers all your organizations (for example Example-Team and Example-Group). It is encrypted before it is saved and is only ever sent to dev.azure.com."]}</p>
        <SignInButtons only="microsoft" />
        <AdoConnectForm onConnected={() => window.location.reload()} />
        <SecurityNote />
      </div> : <form onSubmit={submit} className="rounded-[32px] border border-line bg-card px-7 py-8 shadow-[0_40px_80px_-56px_rgba(28,25,21,0.85)] sm:px-9">
        <h2 className="font-display text-4xl font-medium tracking-tight">{en.ui["Your API key"]}</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">{en.ui["Company server: a personal access token from your Jira profile. Cloud: an Atlassian API token. It is encrypted before it is saved and is only ever sent to your Jira site."]}</p>
        <div className="mt-5"><SignInButtons only="atlassian" /></div>
        <label className="mt-6 block" htmlFor="site">
          <span className="text-[11px] tracking-[0.18em] text-muted uppercase">{en.ui["Site"]}</span>
          <input
            id="site"
            autoComplete="url"
            placeholder={en.ui["jira.yourcompany.com"]}
            value={site}
            onChange={(event) => setSite(event.target.value)}
            className="mt-2 w-full rounded-2xl border border-line bg-[#fffcf8] px-4 py-3.5 text-[15px] outline-none placeholder:text-faint"
          />
        </label>
        <label className="mt-5 block" htmlFor="jira-email">
          <span className="text-[11px] tracking-[0.18em] text-muted uppercase">{en.ui["Jira email"]}</span>
          <input
            id="jira-email"
            type="email"
            autoComplete="email"
            value={jiraEmail}
            onChange={(event) => setJiraEmail(event.target.value)}
            className="mt-2 w-full rounded-2xl border border-line bg-[#fffcf8] px-4 py-3.5 text-[15px] outline-none"
          />
        </label>
        <label className="mt-5 block" htmlFor="api-key">
          <span className="text-[11px] tracking-[0.18em] text-muted uppercase">{en.ui["API key"]}</span>
          <span className="mt-2 flex rounded-2xl border border-line bg-[#fffcf8]">
            <input
              id="api-key"
              type={showToken ? "text" : "password"}
              autoComplete="off"
              value={token}
              onChange={(event) => setToken(event.target.value)}
              className="w-full bg-transparent px-4 py-3.5 text-[15px] outline-none"
            />
            <button type="button" className="px-4 text-[11px] tracking-[0.14em] text-muted uppercase" onClick={() => setShowToken((value) => !value)}>
              {showToken ? "Hide" : "Show"}
            </button>
          </span>
        </label>
        {message ? (
          <p role="alert" className="mt-5 rounded-2xl border border-copper/25 bg-[#f8efe8] px-4 py-3 text-sm text-copper-deep">
            {message}
          </p>
        ) : null}
        <button
          type="submit"
          disabled={pending}
          className="mt-7 flex h-12 w-full items-center justify-center rounded-full bg-ink text-sm text-paper hover:bg-[#2c261f] disabled:opacity-60"
        >
          {pending ? "Opening your desk…" : "Open my desk"}
        </button>
        <SecurityNote />
      </form>}
    </Entrance>
  );
}
