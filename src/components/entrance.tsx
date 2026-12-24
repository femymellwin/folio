import { en } from "@/lib/i18n/en";
import type { ReactNode } from "react";
import { Brand } from "@/components/brand";

export function Entrance({
  eyebrow,
  title,
  lede,
  aside,
  children,
}: {
  eyebrow: string;
  title: ReactNode;
  lede: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="entrance-shell mx-auto flex min-h-screen w-full max-w-7xl flex-col px-5 py-6 sm:px-8">
      <header className="flex items-center justify-between">
        <Brand />
        {aside}
      </header>
      <main className="grid flex-1 items-center gap-12 py-12 lg:grid-cols-[1.05fr_0.95fr] lg:py-16">
        <section className="entrance-hero">
          <p className="text-xs tracking-[0.2em] text-pine uppercase">{eyebrow}</p>
          <h1 className="mt-5 max-w-xl font-display text-5xl leading-[1.08] font-medium tracking-tight sm:text-6xl">{title}</h1>
          <p className="mt-6 max-w-md text-lg leading-relaxed text-muted">{lede}</p>
          <div className="mt-10 rounded-xl border border-blue-100 bg-white p-5 shadow-sm">
            <div className="mb-5 flex items-center justify-between text-xs"><span className="font-semibold">{en.ui["Your work, organized"]}</span><span className="rounded bg-blue-50 px-2 py-1 text-pine">{en.ui["Preview"]}</span></div>
            {[
              ["Prioritize", "Find the issues that need you first.", "bg-blue-100 text-blue-700"],
              ["Stay in sync", "Read updates across your projects.", "bg-violet-100 text-violet-700"],
              ["Keep your focus", "Save important work for later.", "bg-amber-100 text-amber-700"],
            ].map(([heading, copy, tone], index) => <div key={heading} className="flex items-center gap-3 border-t border-line py-3"><span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg text-xs font-semibold ${tone}`}>{index + 1}</span><div><p className="text-xs font-semibold">{heading}</p><p className="mt-1 text-xs text-muted">{copy}</p></div></div>)}
          </div>
        </section>
        <section className="entrance-card">{children}</section>
      </main>
      <footer className="flex flex-wrap justify-between gap-3 border-t border-line py-5 text-xs text-muted"><span>{en.ui["Folio · A clearer view of your work."]}</span><span>{en.ui["Your connected Jira workspace"]}</span></footer>
    </div>
  );
}

export function Field({
  label,
  id,
  value,
  onChange,
  placeholder,
  type = "text",
  autoComplete,
}: {
  label: string;
  id: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  type?: string;
  autoComplete: string;
}) {
  return (
    <label className="mt-5 block" htmlFor={id}>
      <span className="text-[11px] tracking-[0.18em] text-muted uppercase">{label}</span>
      <input
        id={id}
        type={type}
        autoComplete={autoComplete}
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="mt-2 w-full rounded-2xl border border-line bg-[#fffcf8] px-4 py-3.5 text-[15px] outline-none placeholder:text-faint"
      />
    </label>
  );
}
