"use client";
import {useRightPanel} from "./use-right-panel";
import { useId,useRef,useState } from "react";
import { COLOR_COLLECTIONS,DEFAULT_APPEARANCE,GRADIENTS,DISTRIBUTION_STYLES,TEXTURES,type Appearance,type Texture } from "@/lib/appearance";
import { useAppearance } from "./appearance-provider";
import { SignaturePatternDefs } from "./signature-patterns";

function TextureSample({texture}:{texture:Texture}){
  const id="texture-sample-"+useId().replace(/:/g,"");
  return <svg viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true"><SignaturePatternDefs id={id} texture={texture}/><rect width="100" height="40" fill="var(--signature-1)"/><rect width="100" height="40" fill={`url(#${id})`}/></svg>;
}
function AppearanceDialog({onClose}:{onClose:()=>void}){
  const {appearance,save}=useAppearance();const dialog=useRef<HTMLDialogElement>(null);const close=useRef<HTMLButtonElement>(null);
  const [notice,setNotice]=useState("");const id=useId();
  useRightPanel(dialog,close);
  function update(next:Appearance){setNotice(save(next)?"Saved on this browser.":"Applied for this session. Browser storage is unavailable.");}
  return <dialog ref={dialog} className="appearance-dialog" aria-labelledby={id} onCancel={onClose} onClick={event=>{if(event.target===dialog.current)onClose();}}>
    <header><div><span className="appearance-eyebrow">Signature collection</span><h2 id={id}>Make it your workspace.</h2><p>Choose a palette and texture. Status colors keep their meaning.</p></div><button ref={close} type="button" className="icon-button" aria-label="Close appearance settings" onClick={onClose}>×</button></header>
    <div className="appearance-body">
      <fieldset><legend>Color collection</legend><div className="appearance-collections">{Object.entries(COLOR_COLLECTIONS).map(([key,collection])=><label key={key} className={"appearance-collection"+(appearance.collection===key?" is-chosen":"")}><input type="radio" name={id+"-collection"} value={key} checked={appearance.collection===key} onChange={()=>update({...appearance,collection:key as Appearance["collection"]})}/><span className="appearance-swatches" aria-hidden="true">{collection.colors.map(color=><i key={color} style={{backgroundColor:color}}/>)}</span><strong>{collection.name}</strong></label>)}</div></fieldset>
      <fieldset><legend>Gradient accent</legend><div className="appearance-gradients">{Object.entries(GRADIENTS).map(([key,gradient])=><button type="button" key={key} aria-pressed={appearance.gradient===key} onClick={()=>update({...appearance,gradient:key as Appearance["gradient"]})}><i style={{background:gradient.colors.length?`linear-gradient(120deg,${gradient.colors.join(",")})`:"var(--action-soft)"}} aria-hidden="true"/><span>{gradient.name}</span></button>)}</div><p className="appearance-help">Soft accents on white surfaces. Data and status colors stay consistent.</p></fieldset>
      <fieldset><legend>Surface texture</legend><div className="appearance-textures">{TEXTURES.map(texture=><button key={texture} type="button" aria-pressed={appearance.texture===texture} onClick={()=>update({...appearance,texture})}><TextureSample texture={texture}/><span>{texture==="none"?"Solid":texture[0].toUpperCase()+texture.slice(1)}</span></button>)}</div></fieldset>
      <label className="appearance-intensity">Pattern intensity <output>{appearance.intensity}%</output><input type="range" min="0" max="100" value={appearance.intensity} onChange={event=>update({...appearance,intensity:Number(event.target.value)})}/></label>
      <label className="appearance-chart-select">Overview distribution<select className="ui-input" value={appearance.distribution} onChange={event=>update({...appearance,distribution:event.target.value as Appearance["distribution"]})}>{Object.entries(DISTRIBUTION_STYLES).map(([key,name])=><option key={key} value={key}>{name}</option>)}</select><small>Each view uses the same current counts and exact legend.</small></label>
    </div>
    <footer><span role="status">{notice||"Appearance is stored only on this browser."}</span><button type="button" className="ui-button" onClick={()=>update({...DEFAULT_APPEARANCE})}>Reset style</button><button type="button" className="primary-button" onClick={onClose}>Done</button></footer>
  </dialog>;
}
export function AppearanceSettings(){
  const [open,setOpen]=useState(false);
  return <><button type="button" className="appearance-trigger" aria-label="Dashboard appearance" aria-haspopup="dialog" onClick={()=>setOpen(true)} title="Dashboard appearance"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M12 3a9 9 0 1 0 0 18h1a2.5 2.5 0 0 0 1.8-4.2 1.5 1.5 0 0 1 1.1-2.6H18A3 3 0 0 0 21 11a9 9 0 0 0-9-8Z"/><circle cx="7.5" cy="10" r=".8"/><circle cx="10.5" cy="6.8" r=".8"/><circle cx="15" cy="7.5" r=".8"/></svg><span>Style</span></button>{open&&<AppearanceDialog onClose={()=>setOpen(false)}/>}</>;
}
