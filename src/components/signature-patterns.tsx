"use client";
import { useId, type ReactNode } from "react";
import type { Texture } from "@/lib/appearance";
import { useAppearance } from "./appearance-provider";

const paths:Record<Exclude<Texture,"dots"|"none">,ReactNode>={
  petals:<path d="M7 0Q14 7 7 14Q0 7 7 0M0 7Q7 0 14 7Q7 14 0 7"/>,
  woven:<path d="M0 3h14M0 10h14M3 0v14M10 0v14"/>,
  diagonal:<path d="m-4 4 8-8M0 14 14 0m-4 18 8-8"/>,
  waves:<path d="M0 4Q3.5 0 7 4t7 0M0 11Q3.5 7 7 11t7 0"/>,
  crosshatch:<path d="m0 0 14 14M0 14 14 0"/>,
  hexagon:<path d="M0 3.5 7 0l7 3.5v7L7 14l-7-3.5Z"/>,
  scales:<path d="M-7 0Q0 14 7 0q7 14 14 0M0 7q7 14 14 0"/>,
  chevron:<path d="m0 0 7 7 7-7M0 7l7 7 7-7"/>,
  stars:<path d="M7 2v10M2 7h10M4 4l6 6m0-6-6 6"/>,
  contours:<><circle cx="7" cy="7" r="3"/><circle cx="7" cy="7" r="6"/></>,
  microgrid:<><rect x="2" y="2" width="4" height="4" rx="1"/><rect x="9" y="9" width="4" height="4" rx="1"/></>,
};
export function SignaturePatternDefs({id,texture,scale=1}:{id:string;texture?:Texture;scale?:number}) {
  const {appearance}=useAppearance();const selected=texture??appearance.texture;
  return <defs><pattern id={id} width="14" height="14" patternUnits="userSpaceOnUse" patternTransform={`scale(${scale})`}><g fill="none" stroke="white" strokeWidth="1.05" opacity={appearance.intensity/100}>{selected==="none"?null:selected==="dots"?<><circle cx="3" cy="3" r="1.4" fill="white" stroke="none"/><circle cx="10" cy="10" r="1.4" fill="white" stroke="none"/></>:paths[selected]}</g></pattern></defs>;
}
export function TextureOverlay(){
  const {appearance}=useAppearance();const id="surface-"+useId().replace(/:/g,"");
  if(appearance.texture==="none")return null;
  return <svg className="signature-texture-overlay" width="100%" height="100%" aria-hidden="true" focusable="false"><SignaturePatternDefs id={id}/><rect width="100%" height="100%" fill={`url(#${id})`}/></svg>;
}
