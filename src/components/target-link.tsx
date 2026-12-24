"use client";
import { useState } from "react";
import { SourceIcon } from "./source-icon";
import { en } from "@/lib/i18n/en";
/** The complete destination is visible and copyable, independent of a tooltip. */
export function TargetLink({ href, source }: { href: string | null; source: "jira" | "ado" | "github" }) {
  const [notice,setNotice] = useState("");
  if (!href) return null;
  return <div className={"target-link target-" + source}><SourceIcon source={source} size={19}/><div><span>{source === "github" ? "GitHub source link" : source === "jira" ? en.readOnly.jiraLink : en.readOnly.adoLink}</span><a href={href} target="_blank" rel="noopener noreferrer">{href}<span className="external-link-glyph" aria-hidden="true"> ↗</span></a></div><button type="button" className="target-copy" onClick={async () => { try { await navigator.clipboard.writeText(href); setNotice(en.readOnly.copied); } catch { setNotice(en.readOnly.copyHelp); } }}>{en.readOnly.copy}</button><span role="status" className="target-copy-status">{notice}</span></div>;
}
