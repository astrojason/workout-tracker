import { completeAuthorization, validateAuthorizeRequest } from "@/lib/mcp/oauth";
import { oauthConfig, oauthErrorResponse } from "@/lib/mcp/config";
import { lookupUid } from "@/lib/mcp/firebase-identity";

export const runtime = "nodejs";

// GET ?<authorize params>: checks the request for the consent page (who's asking, where to).
export function GET(req: Request) {
  try {
    const cfg = oauthConfig(req);
    const r = validateAuthorizeRequest(new URL(req.url).searchParams, cfg);
    const deny = new URL(r.redirectUri);
    deny.searchParams.set("error", "access_denied");
    if (r.state !== null) deny.searchParams.set("state", r.state);
    deny.searchParams.set("iss", cfg.origin);
    return Response.json({ clientName: r.clientName, redirectHost: r.redirectHost, denyUrl: deny.toString() }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return oauthErrorResponse(err);
  }
}

// POST { query, idToken, refreshToken }: the signed-in user allowed access; returns where to go.
export async function POST(req: Request) {
  try {
    const cfg = oauthConfig(req);
    const body = (await req.json()) as { query?: string; idToken?: string; refreshToken?: string };
    const redirect = await completeAuthorization(new URLSearchParams(body.query ?? ""), body.idToken ?? "", body.refreshToken ?? "", cfg, { lookupUid });
    return Response.json({ redirect }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return oauthErrorResponse(err);
  }
}
