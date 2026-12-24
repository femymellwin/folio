"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { APPEARANCE_STORAGE_KEY, COLOR_COLLECTIONS, GRADIENTS, DEFAULT_APPEARANCE, DEFAULT_APPEARANCE_JSON, parseAppearance, type Appearance } from "@/lib/appearance";

const AppearanceContext=createContext<{appearance:Appearance;save:(next:Appearance)=>boolean}>({appearance:DEFAULT_APPEARANCE,save:()=>false});
function subscribe(notify:()=>void) {
  window.addEventListener("storage",notify);window.addEventListener("folio-appearance",notify);
  return ()=>{window.removeEventListener("storage",notify);window.removeEventListener("folio-appearance",notify);};
}
function snapshot(){try{return localStorage.getItem(APPEARANCE_STORAGE_KEY)??DEFAULT_APPEARANCE_JSON;}catch{return DEFAULT_APPEARANCE_JSON;}}
export function AppearanceProvider({children}:{children:ReactNode}) {
  const raw=useSyncExternalStore(subscribe,snapshot,()=>DEFAULT_APPEARANCE_JSON);
  const stored=useMemo(()=>parseAppearance(raw),[raw]);
  const [session,setSession]=useState<Appearance|null>(null);
  const appearance=session??stored;
  const save=useCallback((next:Appearance)=>{
    const safe=parseAppearance(JSON.stringify(next));
    try{localStorage.setItem(APPEARANCE_STORAGE_KEY,JSON.stringify(safe));setSession(null);window.dispatchEvent(new Event("folio-appearance"));return true;}
    catch{setSession(safe);return false;}
  },[]);
  useEffect(()=>{
    const root=document.documentElement,collection=COLOR_COLLECTIONS[appearance.collection];
    const variables:Record<string,string>={
      "--action":collection.ink,"--action-fill":collection.ink,
      "--action-soft":`color-mix(in srgb,${collection.colors[0]} 7%,white)`,
      "--decor-mint":`color-mix(in srgb,${collection.colors[1]} 12%,white)`,
      "--decor-mint-line":`color-mix(in srgb,${collection.colors[1]} 48%,white)`,
      "--decor-peach":`color-mix(in srgb,${collection.colors[2]} 18%,white)`,
      "--decor-iris-line":`color-mix(in srgb,${collection.colors[0]} 28%,white)`,
    };
    const gradient=GRADIENTS[appearance.gradient];
    variables["--appearance-gradient"]=gradient.colors.length?`linear-gradient(110deg,#fff 32%,${gradient.colors.map(color=>`color-mix(in srgb,${color} 12%,white)`).join(",")})`:"linear-gradient(110deg,#fff 43%,var(--action-soft))";
    collection.colors.forEach((color,index)=>{variables["--signature-"+(index+1)]=color;});
    const previous=Object.keys(variables).map(key=>[key,root.style.getPropertyValue(key)]);
    const previousCollection=root.getAttribute("data-collection"),previousTexture=root.getAttribute("data-texture");
    Object.entries(variables).forEach(([key,value])=>root.style.setProperty(key,value));
    root.setAttribute("data-collection",appearance.collection);root.setAttribute("data-texture",appearance.texture);
    return ()=>{previous.forEach(([key,value])=>value?root.style.setProperty(key,value):root.style.removeProperty(key));if(previousCollection===null)root.removeAttribute("data-collection");else root.setAttribute("data-collection",previousCollection);if(previousTexture===null)root.removeAttribute("data-texture");else root.setAttribute("data-texture",previousTexture);};
  },[appearance.collection,appearance.texture,appearance.gradient]);
  return <AppearanceContext.Provider value={{appearance,save}}>{children}</AppearanceContext.Provider>;
}
export function useAppearance(){return useContext(AppearanceContext);}
