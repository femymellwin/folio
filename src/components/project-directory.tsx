"use client";
import {useState} from "react";
import type {ExplorerAction,ExplorerRow} from "@/lib/workspace-model";
import {resourceTargetUrl} from "@/lib/external-links";
import {UiIcon} from "./ui-icon";

type Stats=Record<string,{todo:number;doing:number;done:number;mine:number;overdue:number}>;
export function ProjectDirectory({rows,action,site,stats,onNavigate}:{rows:ExplorerRow[];action:"projects"|"boards";site:string;stats:Stats;onNavigate:(action:ExplorerAction,target?:string)=>void}){
  const [search,setSearch]=useState(""),[type,setType]=useState(""),[focus,setFocus]=useState(false),[layout,setLayout]=useState<"cards"|"list">("list");
  const projects=action==="projects",noun=projects?"projects":"boards";
  const counts=(row:ExplorerRow)=>projects?stats[row.subtitle??row.id]:undefined;
  const open=(row:ExplorerRow)=>{const count=counts(row);return count?count.todo+count.doing:0;};
  const types=[...new Set(rows.map(row=>String(row.cells.Type??"")).filter(Boolean))].sort();
  const needle=search.trim().toLowerCase();
  const visible=rows.filter(row=>(!needle||[row.title,row.subtitle,row.cells.Lead].join(" ").toLowerCase().includes(needle))&&(!type||row.cells.Type===type)&&(!focus||open(row)>0)).sort((a,b)=>open(b)-open(a)||a.title.localeCompare(b.title));
  const withWork=rows.filter(row=>open(row)>0).length,visibleWithWork=visible.filter(row=>open(row)>0).length,totalOpen=visible.reduce((sum,row)=>sum+open(row),0);
  return <div className="project-directory">

    <div className="directory-toolbar"><label className="directory-search"><UiIcon name="search" size={18}/><span className="sr-only">Search {noun}</span><input type="search" placeholder={"Search "+noun+" by name or key…"} value={search} onChange={event=>setSearch(event.target.value)}/></label>{types.length>1&&<label><span className="sr-only">Filter {noun} by type</span><select className="ui-select" value={type} onChange={event=>setType(event.target.value)}><option value="">All types</option>{types.map(value=><option key={value} value={value}>{value}</option>)}</select></label>}{projects&&<button className="directory-focus-filter" type="button" aria-pressed={focus} onClick={()=>setFocus(value=>!value)}>With open work <span>{withWork}</span></button>}<div className="directory-layout" role="group" aria-label="Directory layout"><button type="button" aria-label="Project cards" aria-pressed={layout==="cards"} onClick={()=>setLayout("cards")}><UiIcon name="grid" size={17}/><span>Cards</span></button><button type="button" aria-label="Compact project list" aria-pressed={layout==="list"} onClick={()=>setLayout("list")}><UiIcon name="list" size={17}/><span>List</span></button></div></div>
    <div className="directory-results-label" role="status"><strong>{visible.length} {noun}</strong><span>{projects?`${totalOpen} open tickets loaded · ${visibleWithWork} projects with open work`:"Choose a board to view its work"}{focus?" · Filtered to open work":""}</span>{(search||type||focus)&&<button className="text-action" type="button" onClick={()=>{setSearch("");setType("");setFocus(false);}}>Clear filters</button>}</div>
    {visible.length?<ul className={"directory-results layout-"+layout}>{visible.map(row=>{
      const count=counts(row),openCount=open(row),href=resourceTargetUrl(site,action,row),lead=row.cells.Lead&&row.cells.Lead!=="Not supplied"?String(row.cells.Lead):null;
      return <li key={row.id} className={"project-directory-card"+(openCount?" has-open-work":"")}><div className="directory-card-identity"><span className="directory-project-mark" aria-hidden="true">{(projects?row.subtitle:row.title)?.slice(0,2).toUpperCase()||<UiIcon name="folder"/>}</span><div><span className="directory-card-meta"><span>{row.subtitle||"Board "+row.id}</span>{row.cells.Type&&<span className="directory-type">{row.cells.Type}</span>}</span><h2><button type="button" onClick={()=>row.action&&onNavigate(row.action,row.target)}>{row.title}</button></h2>{lead&&<p className="directory-lead">Lead · {lead}</p>}</div></div>
      {projects&&<div className="directory-card-work">{count?<><div className="directory-work-count"><strong>{openCount}</strong><span>open {openCount===1?"ticket":"tickets"} loaded</span>{count.overdue>0&&<span className="directory-overdue">{count.overdue} overdue</span>}</div>{openCount>0&&<><div className="directory-work-bar" role="img" aria-label={count.todo+" to do and "+count.doing+" active"}><i style={{width:count.todo/openCount*100+"%"}}/><i style={{width:count.doing/openCount*100+"%"}}/></div><p className="directory-work-legend"><span><i/>{count.todo} to do</span><span><i/>{count.doing} active</span></p></>}</>:<p className="directory-not-loaded">Open project to load its tickets.</p>}</div>}
      <footer className="directory-card-actions"><button type="button" className="directory-open" onClick={()=>row.action&&onNavigate(row.action,row.target)}>{projects?"View project":"Open board"}<UiIcon name="arrow" size={16}/></button>{href&&<a href={href} target="_blank" rel="noopener noreferrer" title={href} aria-label={"Open "+row.title+" in Jira"}>Jira<UiIcon name="external" size={14}/></a>}</footer></li>;
    })}</ul>:<div className="directory-empty"><UiIcon name="search" size={26}/><h2>{rows.length?"No matching "+noun:"No "+noun+" returned"}</h2><p>{rows.length?"Try a different name or clear your filters.":"Check your Jira access or refresh to try again."}</p></div>}
    {projects&&<p className="directory-coverage"><UiIcon name="layers" size={15}/>Ticket counts use work already loaded into Folio. They are not full project totals.</p>}
  </div>;
}
