export function Brand() {
  return (
    <div className="brand flex items-center gap-2.5">
      <span className="brand-mark grid h-9 w-9 place-items-center rounded-xl bg-pine text-white" aria-hidden="true">
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none"><path d="M5 20V4h14M5 10h11M5 16h7" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </span>
      <span className="brand-wordmark text-2xl font-semibold tracking-tight">{en.ui["Folio"]}<span className="text-pine">{en.ui["."]}</span></span>
    </div>
  );
}import { en } from "@/lib/i18n/en";

