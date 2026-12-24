"use client";
import {useMemo,useRef,useState} from "react";
import type {DashboardData,SourceId} from "@/lib/types";
import {connectedSources,SOURCE_IDS,sourceLabel} from "@/lib/sources";
import {workspaceSourceIds} from "@/lib/workspace-sources";
import {SourceIcon} from "./source-icon";
import {UiIcon} from "./ui-icon";
import {ProcessingIndicator} from "./processing-indicator";
import {useRightPanel} from "./use-right-panel";

export function useWorkspaceSources(data:DashboardData,accountEmail?:string){
  const connected=useMemo(()=>data.sources?.connected??connectedSources(data),[data]);
  const server=useMemo(()=>workspaceSourceIds(data.sources?.configured,connected),[data.sources?.configured,connected]),base=server.join(","),scope=data.mode+":"+(accountEmail??data.email);
  const [override,setOverride]=useState<{scope:string;base:string;value:SourceId[]}|null>(null);
  const [saving,setSaving]=useState(false),[error,setError]=useState("");
  const configured=override?.scope===scope&&override.base===base?override.value:server;
  async function save(value:SourceId[]){
    setSaving(true);setError("");
    try{
      if(!value.length)throw new Error("Choose at least one source.");
      if(data.mode!=="sample"){
        const response=await fetch("/api/preferences",{method:"PATCH",headers:{"Content-Type":"application/json","X-Folio-Action":"1"},body:JSON.stringify({workspaceSources:value})});
        const result=await response.json();if(!response.ok)throw new Error(result.error??"Could not save workspace sources.");
      }
      setOverride({scope,base,value});
    }catch(cause){const message=cause instanceof Error?cause.message:"Could not save workspace sources.";setError(message);throw new Error(message);}
    finally{setSaving(false);}
  }
  return {connected,configured,saving,error,save};
}

export function WorkspaceSourceSettings({configured,connected,saving,error,onSave,onClose,sample=false}:{sample?:boolean;configured:SourceId[];connected:SourceId[];saving:boolean;error:string;onSave:(sources:SourceId[])=>Promise<void>;onClose:()=>void}){
  const dialog=useRef<HTMLDialogElement>(null),close=useRef<HTMLButtonElement>(null);
  const [draft,setDraft]=useState<SourceId[]>(configured),[localError,setLocalError]=useState("");
  useRightPanel(dialog,close);
  async function save(){setLocalError("");try{await onSave(draft);onClose();}catch(cause){setLocalError(cause instanceof Error?cause.message:"Could not save workspace sources.");}}
  return <dialog ref={dialog} className="right-panel workspace-sources-panel" aria-labelledby="workspace-sources-title" onCancel={event=>{if(saving)event.preventDefault();else onClose();}} onClick={event=>{if(event.target===dialog.current&&!saving)onClose();}}>
    <header className="panel-heading"><div><span className="panel-eyebrow">Workspace setup</span><h2 id="workspace-sources-title">Choose your sources</h2><p>Build a workspace around the tools you use.</p></div><button ref={close} className="icon-button" type="button" aria-label="Close workspace sources" disabled={saving} onClick={onClose}>×</button></header>
    <div className="workspace-sources-body"><fieldset disabled={saving}><legend>Start with a setup</legend><div className="source-presets">{SOURCE_IDS.map(id=><button className="ui-button" key={id} type="button" aria-pressed={draft.length===1&&draft[0]===id} onClick={()=>setDraft([id])}>{sourceLabel(id)} only</button>)}<button className="ui-button" type="button" aria-pressed={draft.length===3} onClick={()=>setDraft([...SOURCE_IDS])}>All three</button></div></fieldset>
    <fieldset className="source-configuration-options" disabled={saving}><legend>Or choose a combination</legend>{SOURCE_IDS.map(id=><label className={"source-configuration-option"+(draft.includes(id)?" is-selected":"")} key={id}><span className="source-configuration-icon"><SourceIcon source={id} size={26}/></span><span><strong>{sourceLabel(id)}</strong><small>{id==="jira"?"Projects, boards, sprints and issues":id==="ado"?"Work items, iterations and team capacity":"Organization projects, issues and pull requests"}</small><em>{connected.includes(id)?"Connection saved":"Connect after choosing this source"}</em></span><input type="checkbox" checked={draft.includes(id)} onChange={()=>setDraft(current=>SOURCE_IDS.filter(source=>source===id?!current.includes(id):current.includes(source)))}/></label>)}</fieldset>
    <div className="source-configuration-note"><UiIcon name="layers" size={19}/><p>{draft.length===1?"One source, one focused workspace. Folio uses its icon and navigation, with no source dropdown.":"Your header will offer only these sources. The navigation and dashboard follow your current selection."}</p></div><p className="source-configuration-retention">Saved connections are kept when you turn a source off. Folio stops reading that source in this workspace. {sample?"This sample setup lasts for this session.":"This setting is saved to your account."}</p>{(localError||error)&&<p className="inline-error" role="alert">{localError||error}</p>}</div>
    <footer className="panel-footer"><span>{draft.length} {draft.length===1?"source":"sources"} selected</span><button className="primary-button" type="button" disabled={saving||!draft.length} onClick={save}>{saving?<ProcessingIndicator compact>Saving setup…</ProcessingIndicator>:<>Save workspace<UiIcon name="check" size={16}/></>}</button></footer>
  </dialog>;
}
