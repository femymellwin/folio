"use client";

import { useMemo, useSyncExternalStore } from "react";

function subscribe(notify: () => void) {
  window.addEventListener("storage", notify);
  window.addEventListener("folio-saved", notify);
  return () => {
    window.removeEventListener("storage", notify);
    window.removeEventListener("folio-saved", notify);
  };
}

export function useSavedIssues(scope: string) {
  const storageKey = `folio:saved:${scope}`;
  const raw = useSyncExternalStore(subscribe, () => {
    try { return localStorage.getItem(storageKey) ?? "[]"; } catch { return "[]"; }
  }, () => "[]");
  const keys = useMemo<string[]>(() => {
    try {
      const value: unknown = JSON.parse(raw);
      return Array.isArray(value) ? value.filter((key): key is string => typeof key === "string") : [];
    } catch { return []; }
  }, [raw]);

  function toggle(key: string) {
    try {
      // Read the latest value so rapid clicks and other tabs stay in sync.
      const value: unknown = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
      const current = Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string") : [];
      localStorage.setItem(storageKey, JSON.stringify(current.includes(key) ? current.filter((entry) => entry !== key) : [...current, key]));
      window.dispatchEvent(new Event("folio-saved"));
      return true;
    } catch { return false; }
  }
  return { keys, toggle };
}
