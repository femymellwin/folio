"use client";
import {useId,useRef,useState,type ReactNode} from "react";
import {useRightPanel} from "./use-right-panel";
import {UiIcon} from "./ui-icon";

/** Secondary page context lives beside the work and opens only on request. */
export function PageDetails({title,description,eyebrow,children,label="Details"}:{title:string;description?:string;eyebrow?:string;children?:ReactNode;label?:string}){
  const [open,setOpen]=useState(false),id=useId();
  const dialog=useRef<HTMLDialogElement>(null),close=useRef<HTMLButtonElement>(null);
  useRightPanel(dialog,close,open);
  return <><button type="button" className="ui-button page-details-trigger" onClick={()=>setOpen(true)} aria-label={"Details for "+title} aria-haspopup="dialog" aria-expanded={open}><UiIcon name="info" size={16}/>{label}</button>{open&&<dialog ref={dialog} className="right-panel page-details-panel" aria-labelledby={id} onCancel={()=>setOpen(false)} onClick={event=>{if(event.target===dialog.current)setOpen(false);}}><header className="panel-heading"><div>{eyebrow&&<span className="panel-eyebrow">{eyebrow}</span>}<h2 id={id}>{title}</h2></div><button ref={close} type="button" className="icon-button" aria-label="Close page details" onClick={()=>setOpen(false)}>×</button></header><div className="page-details-body">{description&&<p className="page-details-description">{description}</p>}{children}</div></dialog>}</>;
}
