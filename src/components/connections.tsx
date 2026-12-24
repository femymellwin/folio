"use client";
import { GitHubConnectionCard } from "./github-connect";
import type { ConnectionStatus } from "@/lib/accounts";
import { SourceIcon } from "./source-icon";
import { en } from "@/lib/i18n/en";
import { useRouter } from "next/navigation";
import type { OrgCheck } from "@/lib/ado-discovery";
import { useEffect, useState, type FormEvent } from "react";
import { PageHeading } from "./page-ui";

type Status = {
  github?:ConnectionStatus["github"];
  jira: { site: string; email: string; ok: boolean } | null;
  ado: { orgs: string[]; user: string; savedAt: string; checks?: OrgCheck[]; tokens?: number; ok: boolean } | null;
};

const PAT_HELP = "https://learn.microsoft.com/azure/devops/organizations/accounts/use-personal-access-tokens-to-authenticate";
const JIRA_HELP = "https://id.atlassian.com/manage-profile/security/api-tokens";

/** Azure DevOps personal access token form. The token is sent once to this app's server, verified, then stored encrypted. */
export function AdoConnectForm({ onConnected, compact = false, add = false }: { onConnected: (result: { user: string; orgs: string[]; refused: string[] }) => void; compact?: boolean; add?: boolean }) {
  const [token, setToken] = useState("");
  const [orgs, setOrgs] = useState("");
  const [show, setShow] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault();
    setPending(true); setError("");
    try {
      const response = await fetch("/api/ado/connect", { method: "POST", headers: { "Content-Type": "application/json", "X-Folio-Action": "1" }, body: JSON.stringify({ token: token.trim(), orgs: orgs.split(/[\s,]+/).filter(Boolean), ...(add ? { add: true } : {}) }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Could not connect Azure DevOps.");
      setToken("");
      onConnected(body);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not connect Azure DevOps."); }
    finally { setPending(false); }
  }
  return <form className={"connect-form" + (compact ? " is-compact" : "")} onSubmit={submit}>
    <label htmlFor="ado-token"><span>{en.ui["Personal access token"]}</span>
      <span className="connect-secret"><input id="ado-token" type={show ? "text" : "password"} autoComplete="off" spellCheck={false} value={token} onChange={(event) => setToken(event.target.value)} required minLength={20} maxLength={200} placeholder={en.ui["Paste the token from Azure DevOps"]} /><button type="button" onClick={() => setShow((value) => !value)}>{show ? "Hide" : "Show"}</button></span>
    </label>
    <label htmlFor="ado-orgs"><span>{en.ui["Organizations "]}<small>{en.ui["(optional, found automatically)"]}</small></span>
      <input id="ado-orgs" value={orgs} onChange={(event) => setOrgs(event.target.value)} placeholder={en.ui["e.g. Example-Team, Example-Group"]} />
    </label>
    <details className="connect-help"><summary>{en.ui["How do I create a token? (1 minute)"]}</summary><ol>
      <li>{en.ui["Open "]}<b>{en.ui["dev.azure.com"]}</b>{en.ui[" → your avatar (top right) → "]}<b>{en.ui["Personal access tokens"]}</b>{en.ui[" → "]}<b>{en.ui["New Token"]}</b>{en.ui["."]}</li>
      <li>{en.ui["Organization: "]}<b>{en.ui["All accessible organizations"]}</b>{en.ui[", so one token covers every org you belong to."]}</li>
      <li>{en.ui["Expiration: the shortest that suits you (30–90 days). Folio will tell you when it stops working."]}</li>
      <li>{en.ui["Scopes: "]}<b>{en.ui["Custom defined"]}</b>{en.ui[" → tick "]}<b>{en.ui["Work Items: Read"]}</b>{en.ui[", "]}<b>{en.ui["Project and Team: Read"]}</b>{en.ui[", and "]}<b>{en.ui["User Profile: Read"]}</b>{en.ui[". Nothing that writes."]}</li>
      <li>{en.ui["Copy the token and paste it above. "]}<a href={PAT_HELP} target="_blank" rel="noreferrer">{en.ui["Microsoft's guide ↗"]}</a></li>
    </ol></details>
    {error && <p role="alert" className="inline-error">{error}</p>}
    <button type="submit" className="primary-button" disabled={pending}>{pending ? "Checking with Azure DevOps…" : "Connect Azure DevOps"}</button>
  </form>;
}

export function JiraConnectForm({ defaultEmail, onSubmit, pending, error }: { defaultEmail: string; onSubmit: (input: { site: string; email: string; token: string }) => void; pending: boolean; error: string | null }) {
  const [site, setSite] = useState("");
  const [email, setEmail] = useState(defaultEmail);
  const [token, setToken] = useState("");
  const [show, setShow] = useState(false);
  return <form className="connect-form" onSubmit={(event) => { event.preventDefault(); onSubmit({ site: site.trim(), email: email.trim(), token: token.trim() }); }}>
    <label htmlFor="jira-site"><span>{en.ui["Jira site"]}</span><input id="jira-site" autoComplete="url" placeholder={en.ui["yourcompany.atlassian.net"]} value={site} onChange={(event) => setSite(event.target.value)} required /></label>
    <label htmlFor="jira-mail"><span>{en.ui["Jira email"]}</span><input id="jira-mail" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required /></label>
    <label htmlFor="jira-token"><span>{en.ui["API token"]}</span>
      <span className="connect-secret"><input id="jira-token" type={show ? "text" : "password"} autoComplete="off" spellCheck={false} value={token} onChange={(event) => setToken(event.target.value)} required minLength={10} /><button type="button" onClick={() => setShow((value) => !value)}>{show ? "Hide" : "Show"}</button></span>
    </label>
    <details className="connect-help"><summary>{en.ui["How do I create a token?"]}</summary><ol>
      <li>{en.ui["Jira Cloud: open "]}<a href={JIRA_HELP} target="_blank" rel="noreferrer">{en.ui["id.atlassian.com → Security → API tokens ↗"]}</a>{en.ui[" and choose "]}<b>{en.ui["Create API token"]}</b>{en.ui[". Give it a short expiry."]}</li>
      <li>{en.ui["Jira Data Center: your avatar → "]}<b>{en.ui["Profile"]}</b>{en.ui[" → "]}<b>{en.ui["Personal Access Tokens"]}</b>{en.ui[" → "]}<b>{en.ui["Create token"]}</b>{en.ui["."]}</li>
    </ol></details>
    {error && <p role="alert" className="inline-error">{error}</p>}
    <button type="submit" className="primary-button" disabled={pending}>{pending ? "Checking with Jira…" : "Connect Jira"}</button>
  </form>;
}

/** "Sign in with Microsoft / Atlassian": shown only when this server has the app registrations configured. */
export function SignInButtons({ only, add = false, tenant }: { only?: "microsoft" | "atlassian"; add?: boolean; tenant?: string }) {
  const [enabled, setEnabled] = useState<{ microsoft: boolean; atlassian: boolean } | null>(null);
  useEffect(() => {
    const abort = new AbortController();
    fetch("/api/oauth/providers", { signal: abort.signal }).then((response) => response.json()).then((body) => { if (!abort.signal.aborted) setEnabled(body); }).catch(() => {});
    return () => abort.abort();
  }, []);
  if (!enabled || (!enabled.microsoft && !enabled.atlassian)) return null;
  const query = (provider: string) => `/api/oauth/${provider}/start?${new URLSearchParams({ ...(add ? { add: "1" } : {}), ...(tenant ? { tenant } : {}) })}`;
  return <div className="signin-buttons">
    {enabled.microsoft && only !== "atlassian" && <a className="signin-button signin-microsoft" href={query("microsoft")}><span aria-hidden="true" className="ms-mark"><i /><i /><i /><i /></span>{add ? "Sign in with another Microsoft account" : "Sign in with Microsoft"}<small>Azure DevOps · your own permissions</small></a>}
    {enabled.atlassian && only !== "microsoft" && <a className="signin-button signin-atlassian" href={query("atlassian")}><span aria-hidden="true" className="atl-mark">▲</span>Sign in with Atlassian<small>Jira Cloud · your own permissions</small></a>}
    <p className="signin-or"><span>or use a token</span></p>
  </div>;
}

/** After returning from Microsoft or Atlassian: say what happened, then tidy the address bar. */
export function SignInNotice() {
  const [note] = useState(() => {
    if (typeof window === "undefined") return null;
    const params = new URLSearchParams(window.location.search);
    const error = params.get("connect_error");
    const connected = params.get("connected");
    if (!error && !connected) return null;
    return error ? { ok: false, text: error } : { ok: true, text: connected === "ado" ? `Azure DevOps connected with Microsoft sign-in ✓ ${params.get("orgs") ?? ""} organization(s).` : "Jira connected with Atlassian sign-in ✓" };
  });
  useEffect(() => { if (note) window.history.replaceState(null, "", window.location.pathname); }, [note]);
  if (!note) return null;
  return <p role={note.ok ? "status" : "alert"} className={note.ok ? "inline-message" : "inline-error"}>{note.text}</p>;
}

export function SecurityNote() {
  return <ul className="security-note">
    <li>{en.ui["🔐 Tokens are encrypted (AES-256-GCM) before they are saved, and locked to your account."]}</li>
    <li>{en.ui["🙈 They are never sent back to the browser. This page only ever shows “connected”."]}</li>
    <li>{en.readOnly.tokenAdvice}</li>
    <li>{en.ui["🚫 Folio never asks for your Jira or Microsoft password."]}</li>
  </ul>;
}

/** In-app page to see, add, replace or remove connections. */
export function ConnectionsPanel({ email, onChanged,configured=["jira","ado","github"],onConfigure }: { email: string; onChanged: () => void;configured?:import("@/lib/types").SourceId[];onConfigure?:()=>void }) {
  const router = useRouter();
  const [status, setStatus] = useState<Status | null>(null);
  const [revision, setRevision] = useState(0);
  const [editing, setEditing] = useState<"jira" | "ado" | "ado-add" | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [password, setPassword] = useState("");
  useEffect(() => {
    const abort = new AbortController();
    fetch("/api/connections", { signal: abort.signal }).then((response) => response.json()).then((body) => { if (!abort.signal.aborted) setStatus(body); }).catch(() => {});
    return () => abort.abort();
  }, [revision]);
  async function saveJira(input: { site: string; email: string; token: string }) {
    setPending(true); setError(null);
    try {
      const response = await fetch("/api/connect", { method: "POST", headers: { "Content-Type": "application/json", "X-Folio-Action": "1" }, body: JSON.stringify(input) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Could not connect Jira.");
      setEditing(null); setMessage("Jira connected ✓"); setRevision((value) => value + 1); onChanged();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not connect Jira."); }
    finally { setPending(false); }
  }
  async function removeAccount(event: FormEvent) {
    event.preventDefault(); setPending(true); setError(null);
    try { const response = await fetch("/api/account", { method: "DELETE", headers: { "Content-Type": "application/json", "X-Folio-Action": "1" }, body: JSON.stringify({ password }) }); const body = await response.json(); if (!response.ok) throw new Error(body.error); setPassword(""); router.refresh(); onChanged(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not delete account."); } finally { setPending(false); }
  }
  async function rescan() {
    setPending(true); setError(null);
    try { const response = await fetch("/api/ado/connect", { method: "PATCH", headers: { "X-Folio-Action": "1" } }); const body = await response.json(); if (!response.ok) throw new Error(body.error); setRevision(value => value + 1); setMessage("Organizations checked. Only organizations with readable projects appear in the workspace."); onChanged(); }
    catch { setError("Could not re-scan organizations. Try again or replace the token."); }
    finally { setPending(false); }
  }
  async function remove(which: "jira" | "ado") {
    if (!window.confirm(which === "jira" ? "Remove the Jira connection? The stored token is deleted from this app." : "Remove the Azure DevOps connection? The stored token is deleted from this app.")) return;
    setPending(true); setError(null);
    try { const response = await fetch(which === "jira" ? "/api/connect" : "/api/ado/connect", { method: "DELETE", headers: { "X-Folio-Action": "1" } }); if (!response.ok) throw new Error("Could not disconnect. Try again."); setMessage(which === "jira" ? "Jira disconnected." : "Azure DevOps disconnected."); setRevision(value => value + 1); onChanged(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not disconnect."); } finally { setPending(false); }
  }
  return <div className="clean-page">
    <PageHeading title={en.ui["Connections"]} description="Manage the connections enabled for your workspace." details={<section><h3>How your tokens are protected</h3><SecurityNote/></section>} actions={onConfigure&&<button type="button" className="ui-button" onClick={onConfigure}>Choose workspace sources</button>} />

    {message && <p role="status" className="inline-message">{message}</p>}
    {error && <p role="alert" className="inline-error">{error}</p>}
    {!status && <div className="loading-panel" role="status" aria-label={en.ui["Loading connections"]}><div className="skeleton-row"><span /><div><i /><i /></div></div></div>}
    <div className={"connection-grid"+(configured.length===1?" single-provider-connections":"")}>
      {configured.includes("jira")&&<section className="cute-panel connection-card">
        <header><span className="connection-logo jira" aria-hidden="true"><SourceIcon source="jira" size={26}/></span><div><h2>{en.ui["Jira"]}</h2><p className="cute-panel-sub">{en.ui["Issues, projects, boards, epics and reports."]}</p></div>
          <span className={"connection-state " + (status?.jira ? status.jira.ok ? "is-on" : "is-warn" : "")}>{status?.jira ? status.jira.ok ? "Connected" : "Needs a new token" : "Not connected"}</span></header>
        {status?.jira && <dl className="connection-facts"><div><dt>{en.ui["Site"]}</dt><dd>{status.jira.site.replace(/^https:\/\//, "")}</dd></div><div><dt>{en.ui["Account"]}</dt><dd>{status.jira.email}</dd></div></dl>}
        {!status?.jira && <SignInButtons only="atlassian" />}
        {editing === "jira" ? <JiraConnectForm defaultEmail={status?.jira?.email ?? email} onSubmit={(input) => void saveJira(input)} pending={pending} error={error} /> : <div className="connection-actions"><button type="button" className="primary-button" onClick={() => { setEditing("jira"); setError(null); }}>{status?.jira ? "Replace token" : "Connect Jira"}</button>{status?.jira && <button type="button" className="ui-button" onClick={() => void remove("jira")}>{en.ui["Disconnect"]}</button>}</div>}
      </section>}
      {configured.includes("ado")&&<section className="cute-panel connection-card">
        <header><span className="connection-logo ado" aria-hidden="true"><SourceIcon source="ado" size={26}/></span><div><h2>{en.ui["Azure DevOps"]}</h2><p className="cute-panel-sub">{en.ui["Sprints, boards, capacity and the Epic → Feature → Story → Task tree."]}</p></div>
          <span className={"connection-state " + (status?.ado ? status.ado.ok ? "is-on" : "is-warn" : "")}>{status?.ado ? status.ado.ok ? "Connected" : "Needs a new token" : "Not connected"}</span></header>
        {status?.ado && <dl className="connection-facts"><div><dt>{en.ui["Signed in as"]}</dt><dd>{status.ado.user}</dd></div><div><dt>{en.ui["Organizations"]}</dt><dd>{status.ado.orgs.join(", ")}</dd></div><div><dt>{en.ui["Token saved"]}</dt><dd>{new Date(status.ado.savedAt).toLocaleDateString()}</dd></div></dl>}
        {status?.ado?.checks && <ul className="org-chips">{status.ado.checks.map(check => <li key={check.org} className={"org-chip org-" + check.state}><span aria-hidden="true">{check.state === "reachable" ? "✅" : check.state === "empty" ? "📭" : check.state === "denied" ? "🔒" : "⚠️"}</span><span><b>{check.org}</b><small>{check.state === "reachable" ? "Reachable · " + check.projectCount + " projects" : check.state === "empty" ? "No projects" : check.state === "denied" ? "Token not allowed" : "Temporarily unavailable"}</small></span></li>)}</ul>}
        {status?.ado?.checks?.some(check => check.state === "denied") && <p className="tenant-note">🔒 <b>Locked organizations</b> refused this token. Common reasons: the organization blocks tokens that cover all organizations, it belongs to another Microsoft Entra tenant, or you are not a member there. <b>Sign in with Microsoft</b> (if offered above) uses your own identity and usually gets in. Otherwise create a token inside that organization and choose <b>Add a token for another tenant</b>.</p>}
        {!status?.ado && <SignInButtons only="microsoft" />}
        {status?.ado?.checks?.some(check => check.state === "denied") && <SignInButtons only="microsoft" add />}
        {status?.ado && <div className="connection-actions"><button type="button" disabled={pending} className="ui-button" onClick={() => void rescan()}>{pending ? "Scanning…" : "Re-scan organizations"}</button><button type="button" className="ui-button" onClick={() => setEditing(editing === "ado-add" ? null : "ado-add")}>➕ Add a token for another tenant</button>{(status.ado.tokens ?? 1) > 1 && <span className="tenant-count">{status.ado.tokens} tokens in use</span>}</div>}
        {editing === "ado-add" && <AdoConnectForm compact add onConnected={(result) => { setEditing(null); setMessage(`Added ✓ ${result.orgs.join(", ")} now read with the new token.`); setRevision((value) => value + 1); onChanged(); }} />}
        {editing === "ado" ? <AdoConnectForm compact onConnected={(result) => { setEditing(null); setMessage(`Azure DevOps connected ✓ ${result.orgs.length} organization${result.orgs.length === 1 ? "" : "s"}${result.refused.length ? ` (no access to ${result.refused.join(", ")})` : ""}.`); setRevision((value) => value + 1); onChanged(); }} /> : <div className="connection-actions"><button type="button" className="primary-button" onClick={() => setEditing("ado")}>{status?.ado ? "Replace token" : "Connect Azure DevOps"}</button>{status?.ado && <button type="button" className="ui-button" onClick={() => void remove("ado")}>{en.ui["Disconnect"]}</button>}</div>}
      </section>}
      {configured.includes("github")&&<GitHubConnectionCard connection={status?.github} onChanged={()=>{setRevision(value=>value+1);onChanged();}}/>}
    </div>
    <section className="account-danger"><h2>{en.ui["Delete account"]}</h2><p>{en.ui["Permanently remove your account, sessions, encrypted tokens and synced Jira data from this server. Your work in Jira and Azure DevOps is unaffected. Server backups follow your operator’s retention policy."]}</p>{deleting ? <form onSubmit={removeAccount}><label htmlFor="delete-password">{en.ui["Confirm your current password"]}</label><input className="ui-input" id="delete-password" type="password" autoComplete="current-password" required value={password} onChange={event => setPassword(event.target.value)} /><div><button type="submit" className="danger-button" disabled={pending}>{pending ? "Deleting…" : "Permanently delete account"}</button><button type="button" className="ui-button" onClick={() => { setDeleting(false); setPassword(""); }}>{en.ui["Cancel"]}</button></div></form> : <button type="button" className="danger-button" onClick={() => setDeleting(true)}>{en.ui["Delete my account"]}</button>}</section>
  </div>;
}
