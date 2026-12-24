"use client";
import { useEffect, useSyncExternalStore } from "react";
import { sourceFromPreference, sourceLink, sourcePreferenceCookie } from "@/lib/source-links";
import type { SourceFilter } from "@/lib/sources";

const changeEvent = "folio-source-filter";
function subscribe(notify: () => void) {
  window.addEventListener("popstate", notify);
  window.addEventListener(changeEvent, notify);
  return () => {
    window.removeEventListener("popstate", notify);
    window.removeEventListener(changeEvent, notify);
  };
}
function snapshot() { return sourceFromPreference(window.location.search,document.cookie); }

export function useGlobalSource(initialSource: SourceFilter) {
  const raw = useSyncExternalStore(subscribe, snapshot, () => initialSource);
  const source = raw;
  // Old source-card links targeted the work list and caused surprise jumps on reload.
  useEffect(() => {
    if (window.location.hash === "#overview-queue") window.history.replaceState(null, "", window.location.pathname + window.location.search);
    const explicit=new URLSearchParams(window.location.search).has("source");
    if(explicit)document.cookie=sourcePreferenceCookie(source,window.location.protocol==="https:");
  }, [source]);
  function choose(next: SourceFilter) {
    window.history.replaceState(null, "", sourceLink(next, window.location.search));
    document.cookie=sourcePreferenceCookie(next,window.location.protocol==="https:");
    window.dispatchEvent(new Event(changeEvent));
  }
  return [source, choose] as const;
}
