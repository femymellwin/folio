"use client";
import {useEffect,useSyncExternalStore} from "react";
import {decodeWorkNotices,emptyWorkNotices,observeWork,type WorkNoticeState} from "@/lib/work-notifications";
import type {WorkItem} from "@/lib/types";
const cache=new Map<string,WorkNoticeState>(),listeners=new Set<()=>void>(),server=emptyWorkNotices();
const key=(scope:string)=>"folio.notifications.v1:"+scope;
function get(scope:string){if(!cache.has(scope)){let raw=null;try{raw=localStorage.getItem(key(scope));}catch{}cache.set(scope,decodeWorkNotices(raw));}return cache.get(scope)!;}
function publish(scope:string,state:WorkNoticeState){cache.set(scope,state);try{localStorage.setItem(key(scope),JSON.stringify({...state,toastId:null}));}catch{}for(const notify of listeners)notify();}
function subscribe(notify:()=>void){listeners.add(notify);const storage=(event:StorageEvent)=>{if(event.key?.startsWith("folio.notifications.v1:")){for(const scope of cache.keys())if(key(scope)===event.key)cache.delete(scope);notify();}};window.addEventListener("storage",storage);return()=>{listeners.delete(notify);window.removeEventListener("storage",storage);};}
export function useWorkNotifications(scope:string,personal:WorkItem[],discovered:WorkItem[],batch:string,site:string,checkedAt:string){
  const state=useSyncExternalStore(subscribe,()=>get(scope),()=>server);
  useEffect(()=>{const previous=get(scope),next=observeWork(previous,personal,discovered,batch,site,new Date());if(next!==previous)publish(scope,next);},[scope,personal,discovered,batch,site,checkedAt]);
  useEffect(()=>{if(!state.toastId)return;const id=state.toastId,timer=window.setTimeout(()=>{const current=get(scope);if(current.toastId===id)publish(scope,{...current,toastId:null});},8000);return()=>window.clearTimeout(timer);},[scope,state.toastId]);
  const update=(change:(current:WorkNoticeState)=>WorkNoticeState)=>publish(scope,change(get(scope)));
  return {state,dismiss:()=>update(current=>({...current,toastId:null})),markAllRead:()=>update(current=>({...current,notices:current.notices.map(row=>({...row,read:true})),toastId:null})),markRead:(id:string)=>update(current=>({...current,notices:current.notices.map(row=>row.id===id?{...row,read:true}:row),toastId:current.toastId===id?null:current.toastId})),clear:()=>update(current=>({...current,notices:[],toastId:null})),togglePopups:()=>update(current=>({...current,popups:!current.popups,toastId:null}))};
}
