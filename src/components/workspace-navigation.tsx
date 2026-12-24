"use client";
import {useId,useState} from "react";
import type {AppView,NAVIGATION} from "@/lib/navigation";
import {SourceIcon} from "./source-icon";
type NavigationItem=(typeof NAVIGATION)[number];
export function WorkspaceNavigation({items,view,onNavigate,personalCount,githubCount,githubLoading}:{items:NavigationItem[];view:AppView;onNavigate:(view:AppView)=>void;personalCount:number;githubCount:number;githubLoading:boolean}){
  const id=useId();
  const [preferences,setPreferences]=useState<Record<string,{open:boolean;view:AppView}>>({});
  const providerCount=new Set(items.filter(item=>["jira","ado","github"].includes(item.needs??"")).map(item=>item.needs)).size;
  const groupFor=(item:NavigationItem)=>providerCount<=1?(item.needs==="jira"?(item.group==="Jira insights"?"Insights":"Delivery"):item.needs==="ado"||item.needs==="github"?"Delivery":item.group):item.needs==="jira"?"Jira":item.needs==="ado"?"Azure DevOps":item.needs==="github"?"GitHub Enterprise":item.group;
  const groups=[...new Set(items.map(groupFor))];
  return <nav className="sidebar-navigation" aria-label="Main navigation">{groups.map((group,index)=>{
    const rows=items.filter(item=>groupFor(item)===group),provider=rows[0]?.needs,source=providerCount>1&&(provider==="jira"||provider==="ado"||provider==="github")?provider:null;
    const active=rows.some(item=>item.id===view),preference=preferences[group],expanded=preference?.view===view?preference.open:active?true:preference?.open??providerCount<=1;
    const label=group==="Personal"?"Workspace":group==="Settings"?"Manage":group;
    return <section className={"workspace-nav-group"+(source?" source-"+source:"")} key={group}>
      {source?<button type="button" className="workspace-nav-group-toggle" aria-expanded={expanded} aria-controls={id+"-"+index} onClick={()=>setPreferences(value=>({...value,[group]:{open:!expanded,view}}))}><SourceIcon source={source} size={16}/><span>{label}</span><small>{rows.length}</small><svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d={expanded?"m4 6 4 4 4-4":"m6 4 4 4-4 4"}/></svg></button>:<h2 className="workspace-nav-group-label">{label}</h2>}
      <div id={id+"-"+index} className="workspace-nav-items" hidden={!!source&&!expanded}>{rows.map(item=><button type="button" key={item.id} aria-current={view===item.id?"page":undefined} onClick={()=>onNavigate(item.id)} className="sidebar-link" title={item.label}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={item.path}/></svg><span>{item.label}</span>{item.id==="work"&&<span className="nav-count">{personalCount}</span>}{item.id==="github-issues"&&githubCount>0&&<span className="nav-count" title={githubCount+" loaded issues"}>{githubCount.toLocaleString()}{githubLoading?"+":""}</span>}</button>)}</div>
    </section>;
  })}</nav>;
}
