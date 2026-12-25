import type { Metadata } from "next";
import type { ReactNode } from "react";
import localFont from "next/font/local";
import { AppearanceProvider } from "@/components/appearance-provider";
import "./globals.css";
import "./colors.css";
import "./data-views.css";
import "./light-theme.css";
import "./signature.css";
import "./delivery.css";
import "./workspace.css";
import "./scrum.css";
import "./analytics.css";
import "./source-workspace.css";
import "./page-density.css";
import "./color-lift.css";

const consoleText = localFont({src:"./fonts/roboto-latin.woff2",variable:"--font-folio",weight:"400 800",display:"optional",preload:true,adjustFontFallback:"Arial"});

export const metadata: Metadata = {
  title: "Folio",
  description: "Your personal Jira, Azure DevOps and GitHub focus dashboard.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      className={"h-full antialiased " + consoleText.variable}
      suppressHydrationWarning
    >
      <body className="min-h-full"><AppearanceProvider>{children}</AppearanceProvider></body>
    </html>
  );
}
