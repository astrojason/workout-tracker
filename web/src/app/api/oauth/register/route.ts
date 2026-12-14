import { registerClient } from "@/lib/mcp/oauth";
import { oauthConfig, oauthErrorResponse } from "@/lib/mcp/config";

export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const cfg = oauthConfig(req);
    let body: unknown;
    try {
      body = await req.json();
    } catch (err) {
      return Response.json({ error: "invalid_client_metadata", error_description: `Body must be JSON: ${err instanceof Error ? err.message : String(err)}` }, { status: 400 });
    }
    return Response.json(registerClient(body, cfg), { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return oauthErrorResponse(err);
  }
}
