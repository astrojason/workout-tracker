import { authServerMetadata } from "@/lib/mcp/oauth";
import { oauthConfig, oauthErrorResponse } from "@/lib/mcp/config";

export const dynamic = "force-dynamic";

export function GET(req: Request) {
  try {
    return Response.json(authServerMetadata(oauthConfig(req).origin));
  } catch (err) {
    return oauthErrorResponse(err);
  }
}
