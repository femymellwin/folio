import { startSignIn } from "@/lib/oauth-routes";

export const dynamic = "force-dynamic";
export const GET = (request: Request) => startSignIn(request, "atlassian");
