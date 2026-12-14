import { exchangeToken } from "@/lib/mcp/oauth";
import { oauthConfig, oauthErrorResponse } from "@/lib/mcp/config";
import { refreshFirebase } from "@/lib/mcp/firebase-identity";

export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const cfg = oauthConfig(req);
    const type = req.headers.get("content-type") ?? "";
    const form = type.includes("application/json")
      ? new URLSearchParams(Object.entries((await req.json()) as Record<string, string>))
      : new URLSearchParams(await req.text());
    const tokens = await exchangeToken(form, cfg, { refreshFirebase });
    return Response.json(tokens, { headers: { "Cache-Control": "no-store", Pragma: "no-cache" } });
  } catch (err) {
    return oauthErrorResponse(err);
  }
}
