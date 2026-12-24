import { finishSignIn } from "@/lib/oauth-routes";

export const dynamic = "force-dynamic";
export const GET = (request: Request) => finishSignIn(request, "microsoft");
