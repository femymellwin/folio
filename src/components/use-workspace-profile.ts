"use client";
import {useEffect,useState} from "react";
import {parseWorkspaceProfile,type WorkspaceProfile} from "@/lib/workspace-profile";
export function useWorkspaceProfile(scope:string,sample:boolean,initial?:WorkspaceProfile|null){
  const [state,setState]=useState<{key:string;profile:WorkspaceProfile|null;ready:boolean;error:string}>({key:initial!==undefined?scope:"",profile:initial??null,ready:initial!==undefined,error:""});
  const [saving,setSaving]=useState(false);
  useEffect(()=>{
    const abort=new AbortController();
    if(sample){let profile:WorkspaceProfile|null=null;try{profile=parseWorkspaceProfile(JSON.parse(localStorage.getItem("folio.profile:"+scope)??"null"));}catch{/* Missing or obsolete preview preferences. */}queueMicrotask(()=>{if(!abort.signal.aborted)setState({key:scope,profile,ready:true,error:""});});}
    else fetch("/api/preferences",{signal:abort.signal}).then(async response=>{const body=await response.json();if(!response.ok)throw new Error(body.error??"Could not read your profile.");return parseWorkspaceProfile(body.profile??null);}).then(profile=>{if(!abort.signal.aborted)setState({key:scope,profile,ready:true,error:""});}).catch(error=>{if(!abort.signal.aborted)setState({key:scope,profile:null,ready:true,error:error instanceof Error?error.message:"Could not read your profile."});});
    return()=>abort.abort();
  },[scope,sample]);
  async function save(profile:WorkspaceProfile){
    const safe=parseWorkspaceProfile(profile);setSaving(true);
    try{
      if(sample)localStorage.setItem("folio.profile:"+scope,JSON.stringify(safe));
      else{const response=await fetch("/api/preferences",{method:"PATCH",headers:{"Content-Type":"application/json","X-Folio-Action":"1"},body:JSON.stringify({profile:safe})});const body=await response.json();if(!response.ok)throw new Error(body.error??"Could not save your profile.");}
      setState({key:scope,profile:safe,ready:true,error:""});
    }catch(error){const message=error instanceof Error?error.message:"Could not save your profile.";setState(previous=>({...previous,error:message}));throw new Error(message);}
    finally{setSaving(false);}
  }
  return {profile:state.key===scope?state.profile:null,ready:state.key===scope&&state.ready,error:state.error,saving,save};
}
