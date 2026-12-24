import type { ReactNode } from "react";
import {PageDetails} from "./page-details";
export function PageHeading({ title, description, actions, context, eyebrow,details }: { title: string; description?: string; actions?: ReactNode; context?: ReactNode; eyebrow?: string;details?:ReactNode }) {
  return <header className="page-heading"><div className="page-heading-row"><div className="page-heading-title"><h1>{title}</h1>{context&&<div className="page-context">{context}</div>}</div><div className="page-heading-actions">{actions}{(description||details)&&<PageDetails title={title} description={description} eyebrow={eyebrow}>{details}</PageDetails>}</div></div></header>;
}
export function PageNotes({points,title="How this view works"}:{points:string[];title?:string}){return <section className="page-notes"><h3>{title}</h3><ul>{points.map(point=><li key={point}>{point}</li>)}</ul></section>;}
export function MetricStrip({ items }: { items: { label: string; value: string | number; hint?: string; tone?: string }[] }) {
  return <dl className="metric-strip">{items.map((item) => <div key={item.label}><dt>{item.label}</dt><dd className={item.tone ?? ""}>{item.value}</dd>{item.hint && <p>{item.hint}</p>}</div>)}</dl>;
}
export function PageSection({ title, description, actions, children, className = "" }: { title: string; description?: string; actions?: ReactNode; children: ReactNode; className?: string }) {
  return <section className={"page-section " + className}><header><div><h2>{title}</h2>{description && <p>{description}</p>}</div>{actions}</header>{children}</section>;
}
export function EmptyResults({ title = "No matching results", description = "Try a different filter or selection.", action }: { title?: string; description?: string; action?: ReactNode }) {
  return <div className="clean-empty"><span className="empty-state-symbol" aria-hidden="true"><svg width="28" height="28" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="7" y="5" width="18" height="23" rx="3"/><path d="M12 4h8v5h-8zM12 16l3 3 6-6"/></svg></span><h3>{title}</h3><p>{description}</p>{action}</div>;
}
