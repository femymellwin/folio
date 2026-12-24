"use client";
import {useState} from "react";
import type { WorkItem } from "@/lib/types";
import { sourceIdentity } from "@/lib/sources";
import { issueTargetUrl } from "@/lib/external-links";
import { isBlockedWork } from "@/lib/work-presentation";
import { Avatar } from "./visuals";

export type WorkColumn = {id?:string;name:string;statusIds:string[];itemIds?:string[]};
export function WorkBoard({items,columns,onOpen,site=""}:{items:WorkItem[];columns:WorkColumn[];onOpen:(item:WorkItem)=>void;site?:string}) {
  const [limits,setLimits]=useState<Record<string,number>>({});
  return <div className="professional-board" aria-label="Work items by status">{columns.map(column=>{
    const rows=items.filter(item=>column.itemIds?column.itemIds.includes(sourceIdentity(item)):column.statusIds.includes(item.statusId??item.status));
    const id=column.id??JSON.stringify([column.name,column.statusIds]),limit=limits[id]??15;
    const tone=rows.some(item=>item.statusCategory==="indeterminate")?"active":rows.length&&rows.every(item=>item.statusCategory==="done")?"done":"todo";
    return <section key={id} className={"work-column column-"+tone}><header><h3>{column.name}</h3><span>{rows.length}</span></header><div>{rows.length?rows.slice(0,limit).map(item=>{
      const href=issueTargetUrl(item,site),blocked=isBlockedWork(item);
      return <article key={sourceIdentity(item)} className={"work-board-card"+(blocked?" is-blocked":"")}>
        <div className="work-card-meta"><span>{item.type}{item.github?.fields?.Archived==="Yes"?" · Archived":""}</span>{href?<a href={href} target="_blank" rel="noopener noreferrer" title={href}>{item.key} ↗</a>:<span>{item.key}</span>}</div>
        <button type="button" className="work-card-title" onClick={()=>onOpen(item)}>{item.summary}</button>
        {blocked&&<span className="work-card-blocked">Blocked</span>}
        <footer><span className="work-card-person"><Avatar name={item.assignee} size={23}/><span>{item.assignee??"Unassigned"}</span></span><span className={"work-card-priority"+(/highest|critical|blocker|high|major|P0|P1/i.test(item.priority)?" is-high":"")}>{item.priority}</span></footer>
        {(item.storyPoints!=null||item.remainingSeconds!=null)&&<div className="work-card-estimate">{item.storyPoints!=null&&<span>{item.storyPoints} points</span>}{item.remainingSeconds!=null&&<span>{(item.remainingSeconds/3600).toFixed(1)}h left</span>}</div>}
      </article>;
    }):<p className="work-column-empty">No items in this view</p>}</div>{rows.length>limit&&<button type="button" className="work-column-more" onClick={()=>setLimits(value=>({...value,[id]:limit+15}))}>Show {Math.min(15,rows.length-limit)} more · {limit} of {rows.length}</button>}</section>;
  })}</div>;
}
