import { oauthProviders } from "@/lib/oauth";

export const dynamic = "force-dynamic";
export const GET = () => Response.json(oauthProviders(), { headers: { "Cache-Control": "no-store" } });
