import { protectedResourceMetadata } from "@/lib/mcp/oauth";
import { oauthConfig, oauthErrorResponse } from "@/lib/mcp/config";

// RFC 9728 path-specific form of the metadata for the /api/mcp resource; same document.
export const dynamic = "force-dynamic";

export function GET(req: Request) {
  try {
    return Response.json(protectedResourceMetadata(oauthConfig(req).origin));
  } catch (err) {
    return oauthErrorResponse(err);
  }
}
