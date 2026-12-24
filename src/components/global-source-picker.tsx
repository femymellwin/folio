"use client";
import { useRef, useState } from "react";
import type { DashboardData } from "@/lib/types";
import { connectedSources, sourceLabel, type SourceFilter } from "@/lib/sources";
import { sourceHealth } from "@/lib/source-health";
import {useRightPanel} from "./use-right-panel";
import {UiIcon} from "./ui-icon";
import {ProcessingIndicator} from "./processing-indicator";
import { SourceIcon } from "./source-icon";

export function GlobalSourcePicker({ data, value, onChange, onRefresh, onConnections, refreshing, error }: {
  data: DashboardData; value: SourceFilter; onChange: (source: SourceFilter) => void;
  onRefresh: () => void; onConnections: () => void; refreshing: boolean; error: string | null;
}) {
  const dialog=useRef<HTMLDialogElement>(null),dismiss=useRef<HTMLButtonElement>(null);
  const [open,setOpen]=useState(false);
  useRightPanel(dialog,dismiss,open);
  const systems = connectedSources(data);
  const choices=data.sources?.configured??systems;
  const readings = choices.map(source => ({ source, ...sourceHealth(data, source),...(!systems.includes(source)?{state:"unavailable",label:"Not connected",message:"Add a connection for this source in Connections.",lastRead:null}:{}) }));
  const current = readings.filter(reading => value === "all" || reading.source === value);
  const missing=value!=="all"&&!systems.includes(value);
  const limited = missing || !!error || current.some(reading => reading.state !== "ready");
  const status = missing?sourceLabel(value)+" is not connected":refreshing ? "Refreshing sources" : limited ? "A source read needs attention" : data.mode === "sample" ? "Sample workspace" : "Sources read successfully";
  function close(){setOpen(false);}
  return <div className="global-source-picker" data-source={value}>
    {choices.length===1?<span className="global-source-control single-source-identity"><SourceIcon source={choices[0]} size={21}/><strong>{sourceLabel(choices[0])}</strong></span>:<label className="global-source-control">
      <span className="sr-only">Workspace source</span>
      <span className="global-source-icon" aria-hidden="true">{value === "all" ? <UiIcon name="layers" size={21}/> : <SourceIcon source={value} size={21}/>}</span>
      <select aria-label="Workspace source" value={value} onChange={event => { close();onChange(event.target.value as SourceFilter); }}>
        <option value="all">All sources</option>
        {choices.map(id=><option key={id} value={id}>{sourceLabel(id)}</option>)}
      </select>
      <svg className="global-source-chevron" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg>
    </label>}
    <div className="global-source-status">
      <button type="button" onClick={()=>setOpen(true)} aria-haspopup="dialog" aria-expanded={open} className={"source-status-trigger"+(limited?" needs-attention":"")} aria-label={"Connection status: "+status} title={status}>
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><circle cx="10" cy="10" r="7.5"/>{limited ? <path d="M10 5.5v5m0 3h.01"/> : <path d="m6.5 10 2.3 2.3 4.7-5"/>}</svg>
      </button>
      <dialog ref={dialog} className="right-panel source-status-dialog" aria-labelledby="source-panel-title" onCancel={close} onClick={event=>{if(event.target===dialog.current)close();}}><div className="source-status-panel">
        <header><h2 id="source-panel-title">Connection status</h2><button ref={dismiss} type="button" onClick={close} aria-label="Close connection status">×</button></header>
        {missing&&<p className="source-status-message">{sourceLabel(value)} is not connected. Your selection will stay unchanged until you choose another source.</p>}
        {current.map(reading => <section key={reading.source}>
          <div><SourceIcon source={reading.source} size={18}/><h3>{sourceLabel(reading.source)}</h3><span className={"source-status-label "+(reading.state === "ready"?"is-ready":"is-limited")}>{reading.label}</span></div>
          <p>{reading.lastRead ? <>Last successful read <time dateTime={reading.lastRead}>{new Intl.DateTimeFormat("en",{hour:"numeric",minute:"2-digit",timeZone:"UTC"}).format(new Date(reading.lastRead))} UTC</time></> : "No successful read yet"}</p>
          {reading.message && <p className="source-status-message">{reading.message}{reading.state === "stale" && " Showing the last successful view."}</p>}
        </section>)}
        {error && <p className="source-status-message" role="alert">{error}</p>}
        <footer><button type="button" className="text-action" disabled={refreshing} onClick={onRefresh}>{refreshing ? <ProcessingIndicator compact>Refreshing…</ProcessingIndicator> : limited ? "Retry read" : "Refresh sources"}</button>{data.mode === "live" && <button type="button" className="text-action" onClick={() => { close();onConnections(); }}>Connections →</button>}</footer>
      </div>
    </dialog></div>
    <span className="sr-only" role="status">{status}</span>
  </div>;
}
