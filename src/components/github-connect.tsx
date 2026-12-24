"use client";
import { useId, useState, type FormEvent } from "react";
import type { ConnectionStatus } from "@/lib/accounts";
import type { GitHubOrganization } from "@/lib/github";
import { SourceIcon } from "./source-icon";

type ConnectResult={connected:{org:string;user:string}[];skipped:{org:string;message:string}[]};
type Discovery={user:string;organizations:GitHubOrganization[];warnings:string[]};
export function GitHubConnectForm({onConnected,defaultOrgs=[],savedOrg}:{onConnected:(result:ConnectResult)=>void;defaultOrgs?:string[];savedOrg?:string}) {
  const id=useId();
  const [orgs,setOrgs]=useState(defaultOrgs.join(", ")),[token,setToken]=useState("");
  const [discovery,setDiscovery]=useState<Discovery|null>(null),[selected,setSelected]=useState<string[]>([]);
  const [pending,setPending]=useState<"discover"|"save"|null>(null),[error,setError]=useState("");
  function reset(){setDiscovery(null);setSelected([]);setError("");}
  async function discover(event:FormEvent){
    event.preventDefault();setPending("discover");setError("");setDiscovery(null);
    try{
      const response=await fetch("/api/github/discover",{method:"POST",headers:{"Content-Type":"application/json","X-Folio-Action":"1"},body:JSON.stringify({orgs,token,savedOrg})});
      const body=await response.json();if(!response.ok)throw new Error(body.error??"Could not discover organizations.");
      const result=body as Discovery;setDiscovery(result);
      setSelected(result.organizations.filter(entry=>(entry.state==="ready"||entry.state==="empty")&&(!defaultOrgs.length||defaultOrgs.includes(entry.org))).map(entry=>entry.org));
    }catch(cause){setError(cause instanceof Error?cause.message:"Could not discover organizations.");}finally{setPending(null);}
  }
  async function connect(){
    setPending("save");setError("");
    try{
      const response=await fetch("/api/github/connect",{method:"POST",headers:{"Content-Type":"application/json","X-Folio-Action":"1"},body:JSON.stringify({orgs:selected,token,savedOrg})});
      const body=await response.json();if(!response.ok)throw new Error(body.error??"Could not connect GitHub.");
      setToken("");onConnected(body);
    }catch(cause){setError(cause instanceof Error?cause.message:"Could not connect GitHub.");}finally{setPending(null);}
  }
  return <form onSubmit={discover} className="github-connect-form" aria-busy={!!pending}>
    <p>{savedOrg?<>Discover more organizations using the token saved for <strong>{savedOrg}</strong>, or enter a new token below.</>:<>Enter your <strong>github.com</strong> token. Folio will discover the organizations and projects it can read.</>}</p>
    <label htmlFor={id+"-token"}>{savedOrg?"New token (optional)":"Personal access token"}<input id={id+"-token"} className="ui-input" type="password" required={!savedOrg} maxLength={4096} autoComplete="new-password" spellCheck={false} disabled={!!pending} value={token} onChange={event=>{setToken(event.target.value);reset();}} placeholder={savedOrg?"Leave blank to use the saved token":"Paste your GitHub token"}/></label>
    <label htmlFor={id+"-orgs"}>Organization names or project links (optional)<textarea id={id+"-orgs"} className="ui-input" rows={2} maxLength={20000} disabled={!!pending} value={orgs} onChange={event=>{setOrgs(event.target.value);reset();}} placeholder="example-org, another-organization" aria-describedby={id+"-help"}/></label>
    <p id={id+"-help"}>Separate names with commas. You can also paste a link such as https://github.com/orgs/example-org/projects/4. If discovery misses an organization, add its name here.</p>
    <button type="submit" className="ui-button" disabled={!!pending}>{pending==="discover"?"Discovering organizations…":discovery?"Discover again":"Discover organizations"}</button>
    {discovery&&<section className="github-discovery" aria-label="Discovered GitHub organizations"><header><h3>Choose organizations</h3><span>Signed in as {discovery.user}</span></header>{discovery.warnings.map(warning=><p className="inline-message" key={warning}>{warning}</p>)}{!discovery.organizations.length&&<p>No organizations returned. Enter a name above and discover again.</p>}{discovery.organizations.map(entry=>{const available=entry.state==="ready"||entry.state==="empty";return <label key={entry.org} className="github-discovery-row"><input type="checkbox" disabled={!available||!!pending} checked={selected.includes(entry.org)} onChange={event=>setSelected(value=>event.target.checked?[...value,entry.org]:value.filter(org=>org!==entry.org))}/><span><strong>{entry.org}</strong><small>{entry.projectCount!==null?`${entry.projectCount} readable projects · `:""}{entry.message}</small></span></label>;})}<button type="button" className="primary-button" disabled={!!pending||!selected.length} onClick={()=>void connect()}>{pending==="save"?"Verifying and saving…":`Connect ${selected.length||"selected"} organization${selected.length===1?"":"s"}`}</button></section>}
    {error&&<p role="alert" className="inline-error">{error}</p>}
    <p>Use Projects read access and Issues / Pull requests read access for the repositories you need. Organization approval or SSO authorization may be required. Tokens are encrypted on this server. Adding an organization keeps your other connections.</p>
    <a href="https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens" target="_blank" rel="noopener noreferrer">Token permissions guide ↗</a>
  </form>;
}
export function GitHubConnectionCard({connection,onChanged}:{connection:ConnectionStatus["github"];onChanged:()=>void}) {
  const [editing,setEditing]=useState<{orgs:string[];savedOrg?:string}|null>(null),[pending,setPending]=useState(""),[error,setError]=useState(""),[message,setMessage]=useState("");
  const entries=connection?.connections??(connection?[connection]:[]);
  async function disconnect(org:string){
    if(!window.confirm(`Disconnect ${org} from Folio? Its GitHub projects and issues will be unaffected.`))return;
    setPending(org);setError("");
    try{const response=await fetch("/api/github/connect",{method:"DELETE",headers:{"Content-Type":"application/json","X-Folio-Action":"1"},body:JSON.stringify({org})});const body=await response.json();if(!response.ok)throw new Error(body.error??"Could not disconnect this organization.");setEditing(null);setMessage(org+" disconnected.");onChanged();}
    catch(cause){setError(cause instanceof Error?cause.message:"Could not disconnect this organization.");}finally{setPending("");}
  }
  return <section className="cute-panel connection-card"><header><span className="connection-logo" aria-hidden="true"><SourceIcon source="github" size={27}/></span><div><h2>GitHub Enterprise</h2><p className="cute-panel-sub">Organization projects, issues and pull requests · github.com</p></div><span className={"connection-state "+(entries.some(entry=>entry.ok)?"is-on":connection?"is-warn":"")}>{entries.some(entry=>entry.ok)?`${entries.length} connected`:connection?"Replace token":"Not connected"}</span></header>
    {!!entries.length&&<ul className="github-connections">{entries.map(entry=><li key={entry.org}><div><a href={"https://github.com/"+encodeURIComponent(entry.org)} target="_blank" rel="noopener noreferrer">{entry.org} ↗</a><small>{entry.user} · {entry.ok?"Token saved":"Token unavailable"}</small></div><div className="connection-actions"><button type="button" className="ui-button" disabled={!!pending} onClick={()=>setEditing({orgs:[entry.org]})}>Update token</button>{entry.ok&&<button type="button" className="ui-button" disabled={!!pending} onClick={()=>setEditing({orgs:[],savedOrg:entry.org})}>Discover more</button>}<button type="button" className="text-action" disabled={!!pending} onClick={()=>void disconnect(entry.org)}>{pending===entry.org?"Disconnecting…":"Disconnect"}</button></div></li>)}</ul>}
    {message&&<p className="inline-message" role="status">{message}</p>}{error&&<p role="alert" className="inline-error">{error}</p>}
    {editing?<><div className="github-form-heading"><h3>{editing.savedOrg?"Discover more organizations":editing.orgs.length?"Update organization token":"Add a GitHub connection"}</h3><button type="button" className="text-action" onClick={()=>setEditing(null)}>Cancel</button></div><GitHubConnectForm key={editing.savedOrg??(editing.orgs.join(",")||"new")} defaultOrgs={editing.orgs} savedOrg={editing.savedOrg} onConnected={result=>{setEditing(null);setMessage(`Connected ${result.connected.map(entry=>entry.org).join(", ")}.${result.skipped.length?" Could not connect: "+result.skipped.map(entry=>entry.org+" — "+entry.message).join("; "):""}`);onChanged();}}/></>:<div className="connection-actions"><button type="button" className="primary-button" disabled={!!pending} onClick={()=>setEditing({orgs:[]})}>{entries.length?"Add connection":"Connect GitHub"}</button></div>}
  </section>;
}
