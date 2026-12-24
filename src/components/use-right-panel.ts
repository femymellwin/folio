"use client";
import {useEffect,type RefObject} from "react";

const locks=new Set<symbol>();
let bodyOverflow="";

/** Native modal focus containment, with a shared scroll lock and a visible origin. */
export function useRightPanel(dialog:RefObject<HTMLDialogElement|null>,focus:RefObject<HTMLElement|null>,open=true){
  useEffect(()=>{
    if(!open||!dialog.current)return;
    const element=dialog.current,token=Symbol("panel");
    const opener=document.activeElement instanceof HTMLElement?document.activeElement:null;
    const origin=opener?.closest("tr, .kanban-card, .work-card, .work-board-card, .scrum-ticket, .analytics-panel, .workspace-metric")??opener;
    opener?.setAttribute("data-panel-trigger","true");origin?.setAttribute("data-panel-origin","true");
    if(!locks.size){bodyOverflow=document.body.style.overflow;document.body.style.overflow="hidden";}
    locks.add(token);
    element.showModal();focus.current?.focus({preventScroll:true});
    return()=>{
      element.close();locks.delete(token);
      if(!locks.size)document.body.style.overflow=bodyOverflow;
      opener?.removeAttribute("data-panel-trigger");origin?.removeAttribute("data-panel-origin");
      if(opener?.isConnected)opener.focus({preventScroll:true});
    };
  },[dialog,focus,open]);
}
