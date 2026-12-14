import { FirestoreRest } from "./firestore-rest";
import { OAuthError, type OAuthConfig } from "./oauth";

// Server-side settings for the MCP endpoint and its OAuth layer, from environment variables:
//   MCP_TOKEN_SECRET             required, 32+ random characters; seals every token. Rotating it
//                                disconnects every client.
//   MCP_PUBLIC_ORIGIN            optional; the site's public origin when the request URL's isn't it.
//   MCP_ALLOWED_REDIRECT_HOSTS   optional, comma-separated; who may receive authorization codes
//                                (default claude.ai and claude.com, with subdomains).

export function oauthConfig(req: Request): OAuthConfig {
  const secret = process.env.MCP_TOKEN_SECRET;
  if (!secret) throw new OAuthError("server_error", "MCP_TOKEN_SECRET is not configured on the server", 500);
  const origin = (process.env.MCP_PUBLIC_ORIGIN || new URL(req.url).origin).replace(/\/$/, "");
  const allowedRedirectHosts = process.env.MCP_ALLOWED_REDIRECT_HOSTS?.split(",").map((h) => h.trim()).filter(Boolean);
  return { secret, origin, allowedRedirectHosts };
}

export function firestoreFor(idToken: string): FirestoreRest {
  const emulator = process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATOR === "true";
  const projectId = emulator ? "demo-workout-tracker-emulator" : process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  if (!projectId) throw new Error("NEXT_PUBLIC_FIREBASE_PROJECT_ID is not configured on the server");
  return new FirestoreRest({ projectId, idToken, emulatorHost: emulator ? "localhost:8080" : null });
}

export function oauthErrorResponse(err: unknown): Response {
  const e = err instanceof OAuthError ? err : new OAuthError("server_error", err instanceof Error ? err.message : String(err), 500);
  return Response.json(e.toJSON(), { status: e.status, headers: { "Cache-Control": "no-store" } });
}
