import Image from "next/image";
export function SourceIcon({ source, size = 18 }: { source: "jira" | "ado" | "github"; size?: number }) {
  return <Image src={source === "github" ? "/brands/github.svg" : source === "ado" ? "/brands/azure-devops.svg" : "/brands/jira.svg"} width={size} height={size} alt="" aria-hidden="true" unoptimized className="provider-logo" />;
}
