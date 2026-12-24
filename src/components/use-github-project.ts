"use client";
import {useEffect,useState} from "react";
import {collectGitHubProjectPages,type GitHubProjectState} from "@/lib/github-project-loader";
import type {GitHubProjectPage} from "@/lib/github";
export function useGitHubProject(org:string|undefined,number:number,revision:number,pageLimit=1):GitHubProjectState{
  const key=org&&number?org+"/"+number:"";
  const [state,setState]=useState<{key:string;revision:number;limit:number;read:GitHubProjectState}>({key:"",revision:-1,limit:0,read:{data:null,loading:false,error:""}});
  useEffect(()=>{
    if(!org||!number)return;const controller=new AbortController();
    void collectGitHubProjectPages(org,number,async cursor=>{
      const params=new URLSearchParams({action:"project-page",org,number:String(number)});if(cursor)params.set("cursor",cursor);if(revision)params.set("fresh","1");
      const response=await fetch("/api/github?"+params,{signal:controller.signal});let body;
      try{body=await response.json();}catch{throw new Error("Folio could not read the project-page response. Retry the read.");}
      if(!response.ok)throw Object.assign(new Error(body.error??"Could not read this GitHub project."),{status:response.status});
      return body as GitHubProjectPage&{stale?:boolean};
    },read=>setState(previous=>({key,revision,limit:pageLimit,read:previous.key===key&&previous.revision===revision&&read.loading&&(previous.read.data?.items.length??0)>(read.data?.items.length??0)?{...read,data:previous.read.data}:read})),controller.signal,pageLimit);
    return()=>controller.abort();
  },[key,org,number,revision,pageLimit]);
  return state.key===key&&state.revision===revision?{...state.read,loading:state.read.loading||state.limit!==pageLimit}:{data:null,loading:!!key,error:""};
}
