import { attachmentDownload } from "@/lib/attachments";
import { liveVisitor, actionError } from "@/lib/request-context";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { auth } = await liveVisitor();
    const { id } = await context.params;
    const file = await attachmentDownload(auth, new URL(request.url).searchParams.get("key") ?? "", id, request.signal, request.headers.get("range"));
    return new Response(file.body, { status: file.status, headers: file.headers });
  } catch (error) { return actionError(error); }
}
