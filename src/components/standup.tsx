"use client";
import {useEffect,useMemo,useRef,useState} from "react";
import type {WorkItem} from "@/lib/types";
import {sourceIdentity} from "@/lib/sources";
import {scrumPeople,scrumMatches,type ScrumLens} from "@/lib/scrum-review";
import {useRightPanel} from "./use-right-panel";
import {ScrumPersonSummary,ScrumTicketCard} from "./scrum-review";
import {UiIcon} from "./ui-icon";

export function Standup({items,now,onOpen,initialPerson="",site="",reviewedOwners,onReviewed}:{reviewedOwners?:string[];onReviewed?:(names:string[])=>void;items:WorkItem[];now:Date;onOpen:(item:WorkItem)=>void;initialPerson?:string;site?:string}){
  const [open,setOpen]=useState(false),[choice,setChoice]=useState(""),[lens,setLens]=useState<ScrumLens>("all"),[includeDone,setIncludeDone]=useState(false),[limit,setLimit]=useState(10),[localReviewed,setLocalReviewed]=useState<string[]>([]);
  const reviewed=reviewedOwners??localReviewed;
  function setReviewed(next:string[]|((current:string[])=>string[])){const value=typeof next==="function"?next(reviewed):next;if(onReviewed)onReviewed(value);else setLocalReviewed(value);}
  const dialog=useRef<HTMLDialogElement>(null),dismiss=useRef<HTMLButtonElement>(null);
  const allPeople=useMemo(()=>scrumPeople(items,now),[items,now]);
  const people=allPeople.filter(person=>person.open.length>0||includeDone&&person.done.length>0),index=Math.max(0,people.findIndex(person=>person.name===choice)),person=people[index];
  useRightPanel(dialog,dismiss,open&&!!person);
  function choose(name:string){setChoice(name);setLens("all");setLimit(10);dialog.current?.querySelector<HTMLElement>(".standup-review-body")?.scrollTo({top:0,behavior:"instant"});}
  useEffect(()=>{
    if(!open)return;
    const modal=dialog.current;
    const listener=(event:KeyboardEvent)=>{
      if(event.target instanceof HTMLElement&&event.target.closest("input,select,textarea,summary,[contenteditable=true]"))return;
      const next=event.key==="ArrowRight"?Math.min(people.length-1,index+1):event.key==="ArrowLeft"?Math.max(0,index-1):event.key==="Home"?0:event.key==="End"?people.length-1:null;
      if(next!==null&&people[next]){event.preventDefault();setChoice(people[next].name);setLens("all");setLimit(10);modal?.querySelector<HTMLElement>(".standup-review-body")?.scrollTo({top:0,behavior:"instant"});}
    };
    modal?.addEventListener("keydown",listener);return()=>modal?.removeEventListener("keydown",listener);
  },[open,index,people]);
  const rows=person?.open.filter(item=>scrumMatches(item,lens,now))??[];
  function close(){setOpen(false);}
  return <><button type="button" className="primary-button" aria-haspopup="dialog" aria-expanded={open&&!!person} disabled={!allPeople.some(person=>person.open.length)} onClick={()=>{setChoice(initialPerson);setIncludeDone(!allPeople.some(person=>person.open.length));setLens("all");setLimit(10);setOpen(true);}}><UiIcon name="people" size={16}/>Start stand-up</button>
    {open&&person&&<dialog ref={dialog} className="standup-dialog right-panel scrum-standup-dialog" onCancel={close} onClick={event=>{if(event.target===dialog.current)close();}} aria-labelledby="standup-title">
      <header><div><span className="panel-eyebrow">Facilitated daily scrum</span><h2 id="standup-title">One person at a time</h2><p>{index+1} of {people.length} review groups · {people.filter(row=>reviewed.includes(row.name)).length} reviewed</p>{reviewed.length>0&&<button type="button" className="text-action standup-reset-review" onClick={()=>setReviewed([])}>Reset review</button>}</div><button ref={dismiss} type="button" className="icon-button" aria-label="Close stand-up" onClick={close}>×</button></header>
      <div className="standup-review-body"><label className="standup-person-picker"><span>Person · open ticket count</span><select className="ui-input" value={person.name} onChange={event=>choose(event.target.value)}>{people.map(row=><option key={row.name} value={row.name}>{row.name} ({row.open.length})</option>)}</select></label>
        <ScrumPersonSummary person={person}/><p className="standup-day">{now.toLocaleDateString(undefined,{dateStyle:"full"})} · Read-only ticket review</p>
        <div className="scrum-lenses" role="group" aria-label="Stand-up ticket filters">{([["all","All open"],["blocked","Blocked"],["quiet","Quiet · 3d+"],["due","Due soon"]] as const).map(([id,label])=><button type="button" key={id} aria-pressed={lens===id} onClick={()=>{setLens(id);setLimit(10);}}>{label}<b>{person.open.filter(item=>scrumMatches(item,id,now)).length}</b></button>)}</div>
        <div className="scrum-ticket-list">{rows.slice(0,limit).map(item=><ScrumTicketCard key={sourceIdentity(item)} item={item} now={now} onOpen={onOpen} site={site}/>)}{!rows.length&&<p className="standup-empty">No open tickets in this view. Try All open to review this person’s other work.</p>}</div>
        {rows.length>limit&&<button type="button" className="ui-button scrum-show-more" onClick={()=>setLimit(value=>value+10)}>Show {Math.min(10,rows.length-limit)} more · {limit} of {rows.length}</button>}
        <label className="standup-show-completed"><input type="checkbox" checked={includeDone} disabled={!allPeople.some(row=>row.open.length)} onChange={event=>setIncludeDone(event.target.checked)}/>Show completed yesterday (UTC)</label>
        {includeDone&&<details className="standup-completed" open><summary>Completed yesterday <b>{person.done.length}</b></summary><p>Uses the returned resolution date, rather than the last updated date.</p>{person.done.map(item=><ScrumTicketCard key={sourceIdentity(item)} item={item} now={now} onOpen={onOpen} site={site}/>)}{!person.done.length&&<p>No tickets returned with a resolution date yesterday.</p>}</details>}
      </div>
      <footer><div><button type="button" className="ui-button" disabled={index===0} onClick={()=>choose(people[index-1].name)}>← Previous</button><button type="button" className="ui-button" disabled={index===people.length-1} onClick={()=>choose(people[index+1].name)}>Next person<UiIcon name="arrow" size={14}/></button></div><button type="button" className="primary-button" aria-pressed={reviewed.includes(person.name)} onClick={()=>setReviewed(value=>value.includes(person.name)?value.filter(name=>name!==person.name):[...value,person.name])}><UiIcon name="check" size={15}/>{reviewed.includes(person.name)?"Reviewed":"Mark reviewed"}</button><small>← → to move between people. Review marks stay in this session.</small></footer>
    </dialog>}
  </>;
}
