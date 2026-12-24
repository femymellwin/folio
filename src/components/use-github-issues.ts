"use client";
import {useEffect,useState} from "react";
import {collectGitHubIssuePages,type GitHubIssuesRead} from "@/lib/github-issues-loader";
import type {GitHubIssuePage,GitHubIssueState} from "@/lib/github";

export function useGitHubIssues(orgs:string[],revision:number,issueState:GitHubIssueState="open",pageLimit=1){
  const key=JSON.stringify({orgs:[...new Set(orgs)],issueState});
  const [state,setState]=useState<{key:string;revision:number;limit:number;value:GitHubIssuesRead|null}>({key:"",revision:-1,limit:0,value:null});
  useEffect(()=>{
    const controller=new AbortController(),names=(JSON.parse(key) as {orgs:string[]}).orgs;
    void collectGitHubIssuePages(names,async(org,page)=>{
      const params=new URLSearchParams({action:"issues-page",org,page:String(page),state:issueState});if(revision)params.set("fresh","1");
      const response=await fetch("/api/github?"+params,{signal:controller.signal});
      let body;try{body=await response.json();}catch{throw new Error("Folio could not read the issue-page response. Retry loading issues.");}
      if(!response.ok)throw Object.assign(new Error(body.error??"Could not read GitHub issues."),{status:response.status});
      return body as GitHubIssuePage&{stale?:boolean};
    },value=>setState(previous=>({key,revision,limit:pageLimit,value:previous.key===key&&previous.revision===revision&&value.loading&&(previous.value?.issues.length??0)>value.issues.length?{...value,issues:previous.value!.issues}:value})),{signal:controller.signal,pageLimit});
    return()=>controller.abort();
  },[key,revision,issueState,pageLimit]);
  const current=state.key===key&&state.revision===revision;
  return {data:current?state.value:null,loading:!current||state.limit!==pageLimit||!!state.value?.loading,error:current?state.value?.status.filter(entry=>entry.state==="error").map(entry=>entry.org+": "+entry.message).join(" · ")??"":""};
}
