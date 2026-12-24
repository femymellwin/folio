"use client";
import {useState} from "react";
import type {WorkItem} from "@/lib/types";
import {sourceIdentity} from "@/lib/sources";
import {issueTargetUrl} from "@/lib/external-links";
import {formatAgo} from "@/lib/insights";
import {openWorkDistribution} from "@/lib/work-presentation";
import {SCRUM_LENSES,matchesScrumSearch,orderScrumItems,scrumDiscussion,scrumMatches,scrumPeople,scrumSignals,scrumTypeDistribution,uniqueScrumItems,type ScrumLens,type ScrumPerson} from "@/lib/scrum-review";
import {Avatar} from "./visuals";
import {SourceBadge} from "./source-badge";
import {UiIcon} from "./ui-icon";
import {EmptyResults} from "./page-ui";

export function CountedPeopleSelect({items,now,value,onChange,includeCompleted=false,label="Person",disabled=false,unavailable=false}:{disabled?:boolean;unavailable?:boolean;items:WorkItem[];now:Date;value:string;onChange:(name:string)=>void;includeCompleted?:boolean;label?:string}){
  const people=scrumPeople(items,now),options=people.filter(person=>includeCompleted||person.open.length>0);
  return <label className="scrum-person-select"><span>{label}</span><select className="ui-input" aria-label="Person · open ticket counts" disabled={disabled} value={options.some(person=>person.name===value)?value:""} onChange={event=>onChange(event.target.value)}><option value="">Everyone ({unavailable?"—":uniqueScrumItems(people.flatMap(person=>person.open)).length})</option>{options.map(person=><option key={person.name} value={person.name}>{person.name} ({person.open.length})</option>)}</select></label>;
}

export function ScrumToolbar({items,now,owner,onOwner,query,onQuery,includeCompleted,onIncludeCompleted}:{items:WorkItem[];now:Date;owner:string;onOwner:(name:string)=>void;query:string;onQuery:(value:string)=>void;includeCompleted?:boolean;onIncludeCompleted?:(value:boolean)=>void}){
  return <div className="scrum-toolbar"><CountedPeopleSelect items={items} now={now} value={owner} onChange={onOwner} includeCompleted={includeCompleted}/><label className="scrum-search"><UiIcon name="search" size={18}/><span className="sr-only">Search tickets and descriptions</span><input type="search" value={query} onChange={event=>onQuery(event.target.value)} placeholder="Find a ticket, topic or description…"/></label>{onIncludeCompleted&&<label className="scrum-completed-toggle"><input type="checkbox" checked={includeCompleted??false} onChange={event=>onIncludeCompleted(event.target.checked)}/>Include completed</label>}<span className="scrum-count-help">Counts show open tickets · all types{items.some(item=>(item.assignees?.length??0)>1)&&" · Co-assigned tickets count for each owner"}</span></div>;
}

export function ScrumTicketCard({item,now,onOpen,site=""}:{item:WorkItem;now:Date;onOpen:(item:WorkItem)=>void;site?:string}){
  const signals=scrumSignals(item,now),href=issueTargetUrl(item,site),updated=Number.isFinite(Date.parse(item.updated)),done=item.statusCategory==="done";
  return <article className={"scrum-ticket"+(signals.some(signal=>signal.tone==="danger")?" has-danger":"")}>
    <div className="scrum-ticket-top"><div><SourceBadge item={item}/>{href?<a className="scrum-ticket-key" href={href} target="_blank" rel="noopener noreferrer" title={href}>{item.key}<UiIcon name="external" size={13}/></a>:<span>{item.key}</span>}</div><span className={"status-badge status-"+item.statusCategory}>{item.status}</span></div>
    <h3><button type="button" onClick={()=>onOpen(item)}>{item.summary}</button></h3>
    <div className="scrum-ticket-facts"><span>{item.type}</span><span>{item.priority} priority</span>{item.storyPoints!=null&&<span>{item.storyPoints} points</span>}{item.remainingSeconds!=null&&<span>{(item.remainingSeconds/3600).toLocaleString(undefined,{maximumFractionDigits:1})}h remaining</span>}{item.due&&<span>Due {item.due}</span>}<span>{updated?<time dateTime={item.updated} title={item.updated}>Updated {formatAgo(item.updated,now)}</time>:"Update date not returned"}</span></div>
    {signals.length>0&&<div className="scrum-ticket-signals">{signals.map(signal=><span className={"scrum-signal signal-"+signal.tone} key={signal.id}><i/>{signal.label}</span>)}</div>}
    {item.description&&<p className="scrum-description-preview">{item.description.replace(/\s+/g," ").slice(0,220)}{item.description.length>220?"…":""}</p>}
    <details className="scrum-ticket-description"><summary>{item.description?item.descriptionComplete===false?"Description preview":"Description & context":"Description not returned"}<span>{item.description?"Read":"Check source"}</span></summary>{item.description?<p>{item.description}</p>:<p>No description was returned for this ticket. Open its details or source for more context.</p>}{item.descriptionComplete===false&&<p className="scrum-description-note">This is the available description preview. The full source link is below.</p>}</details>
    {!done&&<div className="scrum-discussion"><span><UiIcon name="people" size={15}/>Ask in stand-up</span><ul>{scrumDiscussion(item,now).map(prompt=><li key={prompt}>{prompt}</li>)}</ul></div>}
    <footer><span className="scrum-ticket-owner"><Avatar name={item.assignee} size={22}/>{item.assignee??"Unassigned"}</span><button type="button" className="text-action" onClick={()=>onOpen(item)}>Full details<UiIcon name="arrow" size={14}/></button></footer>
    {href&&<a className="scrum-full-source" href={href} title={href} target="_blank" rel="noopener noreferrer">{href}<UiIcon name="external" size={12}/></a>}
  </article>;
}

export function ScrumBreakdown({items}:{items:WorkItem[]}){
  const status=openWorkDistribution(items),types=scrumTypeDistribution(items),total=items.length;
  return <details className="scrum-breakdown" open><summary><UiIcon name="layers" size={17}/><span>Work mix</span><small>{total} open tickets in this filtered view</small></summary><div className="scrum-breakdown-grid">{[{title:"By workflow",rows:status.map(row=>({name:row.name,count:row.value,color:row.color}))},{title:"By ticket type",rows:types}].map(group=><section key={group.title}><h4>{group.title}</h4><div className="scrum-stacked-bar" role="img" aria-label={group.title+": "+group.rows.map(row=>`${row.name} ${row.count}`).join(", ")}>{group.rows.filter(row=>row.count>0).map(row=><span key={row.name} title={`${row.name}: ${row.count}`} style={{width:(total?row.count/total*100:0)+"%",background:row.color}}/>)}</div><ul>{group.rows.filter(row=>row.count>0).map(row=><li key={row.name}><i style={{background:row.color}}/>{row.name}<b>{row.count}</b></li>)}</ul></section>)}</div></details>;
}

export function ScrumPersonSummary({person}:{person:ScrumPerson}){
  const estimated=person.open.filter(item=>item.remainingSeconds!=null),hours=estimated.reduce((sum,item)=>sum+(item.remainingSeconds??0)/3600,0);
  return <div className="scrum-person-summary"><Avatar name={person.name==="Unassigned"?null:person.name} size={42}/><div><h3>{person.name}<span>({person.open.length})</span></h3><p>{person.doing.length} in progress<span>·</span>{person.blocked.length} blocked<span>·</span>{person.due.length} due soon</p>{estimated.length>0&&<small>{hours.toLocaleString(undefined,{maximumFractionDigits:1})}h known remaining · estimates on {estimated.length}/{person.open.length} open tickets</small>}</div></div>;
}

export function ScrumReviewBody({items,now,owner,onOwner,query,lens,onLens,onOpen,site="",coverage,reviewedOwners,onReviewed}:{reviewedOwners?:string[];onReviewed?:(names:string[])=>void;items:WorkItem[];now:Date;owner:string;onOwner:(name:string)=>void;query:string;lens:ScrumLens;onLens:(lens:ScrumLens)=>void;onOpen:(item:WorkItem)=>void;site?:string;coverage?:string}){
  const [localReviewed,setLocalReviewed]=useState<string[]>([]),[limit,setLimit]=useState(12);
  const reviewed=reviewedOwners??localReviewed;
  function setReviewed(next:string[]|((current:string[])=>string[])){const value=typeof next==="function"?next(reviewed):next;if(onReviewed)onReviewed(value);else setLocalReviewed(value);}
  const people=scrumPeople(items,now).filter(person=>person.open.length>0),person=people.find(row=>row.name===owner);
  const scope=person?person.open:orderScrumItems(people.flatMap(row=>row.open),now),matched=scope.filter(item=>matchesScrumSearch(item,query)),rows=matched.filter(item=>scrumMatches(item,lens,now));
  const counts=Object.fromEntries(Object.keys(SCRUM_LENSES).map(id=>[id,matched.filter(item=>scrumMatches(item,id as ScrumLens,now)).length])) as Record<ScrumLens,number>;
  const completed=people.filter(row=>reviewed.includes(row.name)).length;
  const nextPerson=()=>{const at=people.findIndex(row=>row.name===owner);return people.slice(at+1).find(row=>!reviewed.includes(row.name))??people.find(row=>!reviewed.includes(row.name)&&row.name!==owner)??people[(at+1)%people.length];};
  function choose(name:string){setLimit(12);onLens("all");onOwner(name);}
  return <div className="daily-scrum-review">
    <div className="scrum-brief-heading"><div><span className="scrum-eyebrow">Daily scrum</span><h2>Every person. A clear next step.</h2><p>Open tickets of every type. Review blockers, progress and the next action together.</p></div><div className="scrum-session-progress"><strong>{completed}<span> / {people.length}</span></strong><small>reviews completed this session</small><meter min={0} max={Math.max(1,people.length)} value={completed} aria-label="People reviewed this session"/>{completed>0&&<button className="text-action" type="button" onClick={()=>setReviewed([])}>Reset review</button>}</div></div>
    {coverage&&<p className="scrum-coverage"><UiIcon name="layers" size={15}/>{coverage} Counts cover the loaded scope.</p>}
    {people.length?<div className="scrum-review-grid"><aside className="scrum-rollcall" aria-label="Team roll call"><header><h3>People & open tickets</h3><span>{people.length}</span></header><button type="button" className={"scrum-roster-everyone"+(!person?" is-selected":"")} onClick={()=>choose("")}><UiIcon name="people" size={18}/><span>Everyone</span><b>{uniqueScrumItems(people.flatMap(row=>row.open)).length}</b></button><div className="scrum-roster-list">{people.map(row=>{const blocked=row.blocked.length,active=row.doing.filter(item=>!scrumMatches(item,"blocked",now)).length,other=row.open.length-active-blocked;return <button type="button" key={row.name} className={"scrum-roster-person"+(row.name===owner?" is-selected":"")+(reviewed.includes(row.name)?" is-reviewed":"")} aria-pressed={row.name===owner} onClick={()=>choose(row.name)}><Avatar name={row.name==="Unassigned"?null:row.name} size={30}/><span><strong>{row.name}<b>({row.open.length})</b></strong><small>{row.blocked.length?`${row.blocked.length} blocked`:row.quiet.length?`${row.quiet.length} quiet in progress`:row.name==="Unassigned"?"Confirm ownership":"Ready to review"}</small><span className="scrum-person-meter" aria-hidden="true"><i style={{width:other/row.open.length*100+"%",background:"#c8d7f3"}}/><i style={{width:active/row.open.length*100+"%",background:"#05877a"}}/><i style={{width:blocked/row.open.length*100+"%",background:"#c2375a"}}/></span></span>{reviewed.includes(row.name)&&<UiIcon name="check" size={16}/>}</button>;})}</div><footer>Counts cover open tickets before text filters. Unassigned is an ownership queue. Review marks stay in this session.</footer></aside>
    <section className="scrum-conversation" aria-label="Ticket discussion"><header className="scrum-conversation-heading">{person?<ScrumPersonSummary person={person}/>:<div><h3>Team discussion queue</h3><p>Blockers first, then overdue and quiet work.</p></div>}<div className="scrum-review-actions">{person&&<button type="button" className={"ui-button"+(reviewed.includes(person.name)?" is-reviewed":"")} aria-pressed={reviewed.includes(person.name)} onClick={()=>setReviewed(value=>value.includes(person.name)?value.filter(name=>name!==person.name):[...value,person.name])}><UiIcon name="check" size={15}/>{reviewed.includes(person.name)?"Reviewed":"Mark reviewed"}</button>}<button type="button" className="primary-button" onClick={()=>{const next=nextPerson();if(next)choose(next.name);}}>{person?"Next person":"Review first person"}<UiIcon name="arrow" size={15}/></button></div></header>
      <div className="scrum-lenses" role="group" aria-label="Discussion filters">{Object.entries(SCRUM_LENSES).map(([id,label])=><button type="button" key={id} aria-pressed={lens===id} onClick={()=>{onLens(id as ScrumLens);setLimit(12);}}>{label}<b>{counts[id as ScrumLens]}</b></button>)}</div>
      <ScrumBreakdown items={rows}/><div className="scrum-ticket-list-heading"><h4>{person?"Open tickets to discuss":"Open team tickets"}</h4><span role="status">{rows.length} {rows.length===1?"ticket":"tickets"}</span></div>
      {rows.length?<><div className="scrum-ticket-list">{rows.slice(0,limit).map(item=><ScrumTicketCard item={item} key={sourceIdentity(item)} now={now} onOpen={onOpen} site={site}/>)}</div>{rows.length>limit&&<button type="button" className="ui-button scrum-show-more" onClick={()=>setLimit(value=>value+12)}>Show {Math.min(12,rows.length-limit)} more · {limit} of {rows.length}</button>}</>:<EmptyResults title="No open tickets match this view" description="Try All open or clear your text search." action={<button className="ui-button" type="button" onClick={()=>onLens("all")}>View all open tickets</button>}/>}
    </section></div>:<EmptyResults title="No open tickets in the loaded scope" description="Choose another sprint, board or project. Completed items remain available in the other views."/>}
  </div>;
}

/** Shared by Jira and GitHub board views without requesting a wider data scope. */
export function DailyScrumWorkspace({items,now,onOpen,site="",coverage,initialOwner="",reviewedOwners,onReviewed}:{initialOwner?:string;reviewedOwners?:string[];onReviewed?:(names:string[])=>void;items:WorkItem[];now:Date;onOpen:(item:WorkItem)=>void;site?:string;coverage?:string}){
  const [owner,setOwner]=useState(initialOwner),[query,setQuery]=useState(""),[lens,setLens]=useState<ScrumLens>("all");
  return <div className="scrum-workspace"><ScrumToolbar items={items} now={now} owner={owner} onOwner={name=>{setOwner(name);setQuery("");setLens("all");}} query={query} onQuery={setQuery}/><ScrumReviewBody reviewedOwners={reviewedOwners} onReviewed={onReviewed} items={items} now={now} owner={owner} onOwner={name=>{setOwner(name);setQuery("");}} query={query} lens={lens} onLens={setLens} onOpen={onOpen} site={site} coverage={coverage}/></div>;
}
