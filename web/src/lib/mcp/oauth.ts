import { createHash } from "node:crypto";
import { seal, unseal } from "./token-crypto";

// A stateless OAuth 2.1 authorization server in front of Firebase Auth, so an MCP client such as
// Claude can connect with "Sign in with Google". The user signs in on /oauth/authorize with the
// same Firebase login the app uses; their Firebase ID token and refresh token are sealed into the
// authorization code, then into the access and refresh tokens. Tool calls run as that user
// against Firestore, so the database's own security rules still decide what they can touch.

export const MCP_PATH = "/api/mcp";
export const SCOPE = "workouts";
const CODE_TTL_MS = 5 * 60 * 1000;
const ACCESS_TTL_MS = 55 * 60 * 1000; // never past the Firebase ID token inside it (1 hour)
const DEFAULT_REDIRECT_HOSTS = ["claude.ai", "claude.com"];

export interface OAuthConfig {
  secret: string;
  origin: string; // e.g. https://workout.astrojason.com
  now?: () => number;
  allowedRedirectHosts?: string[]; // a host also allows its subdomains
}

export interface FirebaseGrant {
  uid: string;
  idToken: string;
  refreshToken: string;
}

export interface OAuthDeps {
  // Verifies a Firebase ID token with Google and returns its user id.
  lookupUid: (idToken: string) => Promise<string>;
  // Exchanges a Firebase refresh token for a fresh ID token (and possibly a new refresh token).
  refreshFirebase: (refreshToken: string) => Promise<FirebaseGrant>;
}

export class OAuthError extends Error {
  constructor(public code: string, description: string, public status = 400) {
    super(description);
  }
  toJSON() {
    return { error: this.code, error_description: this.message };
  }
}

interface ClientPayload { typ: "client"; redirect_uris: string[]; client_name: string }
interface CodePayload extends FirebaseGrant { typ: "code"; cid: string; redirect_uri: string; challenge: string; exp: number }
interface RefreshPayload { typ: "refresh"; cid: string; uid: string; refreshToken: string }
interface AccessPayload { typ: "access"; uid: string; idToken: string; exp: number }

const now = (cfg: OAuthConfig) => (cfg.now ?? Date.now)();
const hash = (s: string) => createHash("sha256").update(s).digest("base64url");

export function resourceUrl(origin: string): string {
  return `${origin}${MCP_PATH}`;
}

export function authServerMetadata(origin: string) {
  return {
    issuer: origin,
    authorization_endpoint: `${origin}/oauth/authorize`,
    token_endpoint: `${origin}/api/oauth/token`,
    registration_endpoint: `${origin}/api/oauth/register`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    scopes_supported: [SCOPE],
  };
}

export function protectedResourceMetadata(origin: string) {
  return {
    resource: resourceUrl(origin),
    authorization_servers: [origin],
    scopes_supported: [SCOPE],
    bearer_methods_supported: ["header"],
    resource_name: "Workout Tracker",
  };
}

// ── Dynamic client registration (RFC 7591) ──

function redirectAllowed(uri: string, cfg: OAuthConfig): boolean {
  let url: URL;
  try {
    url = new URL(uri);
  } catch {
    return false;
  }
  if (url.hash) return false;
  const hosts = cfg.allowedRedirectHosts?.length ? cfg.allowedRedirectHosts : DEFAULT_REDIRECT_HOSTS;
  const local = url.protocol === "http:" && (url.hostname === "localhost" || url.hostname === "127.0.0.1");
  if (local) return hosts.includes("localhost");
  return url.protocol === "https:" && hosts.some((h) => url.hostname === h || url.hostname.endsWith(`.${h}`));
}

export function registerClient(body: unknown, cfg: OAuthConfig) {
  const b = (body ?? {}) as { redirect_uris?: unknown; client_name?: unknown };
  const uris = b.redirect_uris;
  if (!Array.isArray(uris) || uris.length === 0 || !uris.every((u) => typeof u === "string")) {
    throw new OAuthError("invalid_redirect_uri", "redirect_uris must be a non-empty list of URLs");
  }
  const bad = uris.find((u) => !redirectAllowed(u, cfg));
  if (bad) throw new OAuthError("invalid_redirect_uri", `Redirect URI not allowed: ${bad}`);
  const clientName = typeof b.client_name === "string" && b.client_name.trim() ? b.client_name.trim().slice(0, 100) : "MCP client";
  const payload: ClientPayload = { typ: "client", redirect_uris: uris, client_name: clientName };
  return {
    client_id: seal(payload, cfg.secret),
    client_id_issued_at: Math.floor(now(cfg) / 1000),
    client_name: clientName,
    redirect_uris: uris,
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    token_endpoint_auth_method: "none",
  };
}

function parseClient(clientId: string | null | undefined, cfg: OAuthConfig): ClientPayload {
  const client = clientId ? unseal<ClientPayload>(clientId, cfg.secret) : null;
  if (client?.typ !== "client") throw new OAuthError("invalid_client", "Unknown client. Remove the connector and add it again.", 401);
  return client;
}

// ── Authorization ──

export interface AuthorizeRequest {
  clientName: string;
  redirectUri: string;
  redirectHost: string;
  state: string | null;
  codeChallenge: string;
  cid: string;
}

// Checks the query string of /oauth/authorize. Throws (to be shown on the page, never redirected)
// when the client or redirect URI can't be trusted, or the request is malformed.
export function validateAuthorizeRequest(params: URLSearchParams, cfg: OAuthConfig): AuthorizeRequest {
  const clientId = params.get("client_id");
  const client = parseClient(clientId, cfg);
  const redirectUri = params.get("redirect_uri") ?? (client.redirect_uris.length === 1 ? client.redirect_uris[0] : null);
  if (!redirectUri || !client.redirect_uris.includes(redirectUri)) {
    throw new OAuthError("invalid_request", "redirect_uri does not match the registered client");
  }
  if (params.get("response_type") !== "code") throw new OAuthError("unsupported_response_type", "response_type must be code");
  const challenge = params.get("code_challenge");
  if (!challenge || params.get("code_challenge_method") !== "S256") {
    throw new OAuthError("invalid_request", "PKCE with code_challenge_method=S256 is required");
  }
  const resource = params.get("resource");
  if (resource && resource.replace(/\/$/, "") !== resourceUrl(cfg.origin)) {
    throw new OAuthError("invalid_target", `Unknown resource ${resource}`);
  }
  return {
    clientName: client.client_name,
    redirectUri,
    redirectHost: new URL(redirectUri).host,
    state: params.get("state"),
    codeChallenge: challenge,
    cid: hash(clientId!),
  };
}

// Called once the user has signed in and allowed access: verifies their Firebase ID token and
// returns where to send the browser, carrying the authorization code.
export async function completeAuthorization(
  params: URLSearchParams, idToken: string, refreshToken: string, cfg: OAuthConfig, deps: Pick<OAuthDeps, "lookupUid">,
): Promise<string> {
  const req = validateAuthorizeRequest(params, cfg);
  if (!idToken || !refreshToken) throw new OAuthError("access_denied", "Sign in before allowing access", 401);
  const uid = await deps.lookupUid(idToken);
  const code: CodePayload = {
    typ: "code", cid: req.cid, redirect_uri: req.redirectUri, challenge: req.codeChallenge,
    exp: now(cfg) + CODE_TTL_MS, uid, idToken, refreshToken,
  };
  const url = new URL(req.redirectUri);
  url.searchParams.set("code", seal(code, cfg.secret));
  if (req.state !== null) url.searchParams.set("state", req.state);
  url.searchParams.set("iss", cfg.origin);
  return url.toString();
}

// ── Token endpoint ──

function jwtExpiryMs(jwt: string): number | null {
  try {
    const payload = JSON.parse(Buffer.from(jwt.split(".")[1], "base64url").toString("utf8")) as { exp?: number };
    return typeof payload.exp === "number" ? payload.exp * 1000 : null;
  } catch {
    // Not an error to surface: an unreadable expiry just falls back to the default lifetime.
    return null;
  }
}

function issueTokens(grant: FirebaseGrant, cid: string, cfg: OAuthConfig) {
  const t = now(cfg);
  const idExp = jwtExpiryMs(grant.idToken);
  const exp = Math.min(t + ACCESS_TTL_MS, idExp ? idExp - 60_000 : Infinity);
  const access: AccessPayload = { typ: "access", uid: grant.uid, idToken: grant.idToken, exp };
  const refresh: RefreshPayload = { typ: "refresh", cid, uid: grant.uid, refreshToken: grant.refreshToken };
  return {
    access_token: seal(access, cfg.secret),
    token_type: "Bearer",
    expires_in: Math.max(0, Math.floor((exp - t) / 1000)),
    refresh_token: seal(refresh, cfg.secret),
    scope: SCOPE,
  };
}

export async function exchangeToken(form: URLSearchParams, cfg: OAuthConfig, deps: Pick<OAuthDeps, "refreshFirebase">) {
  const grantType = form.get("grant_type");
  const clientId = form.get("client_id");

  if (grantType === "authorization_code") {
    const code = unseal<CodePayload>(form.get("code") ?? "", cfg.secret);
    if (code?.typ !== "code" || code.exp < now(cfg)) throw new OAuthError("invalid_grant", "Authorization code is invalid or expired");
    if (!clientId || hash(clientId) !== code.cid) throw new OAuthError("invalid_grant", "Code was issued to another client");
    if (form.get("redirect_uri") && form.get("redirect_uri") !== code.redirect_uri) {
      throw new OAuthError("invalid_grant", "redirect_uri does not match the authorization request");
    }
    const verifier = form.get("code_verifier");
    if (!verifier || hash(verifier) !== code.challenge) throw new OAuthError("invalid_grant", "PKCE verification failed");
    return issueTokens(code, code.cid, cfg);
  }

  if (grantType === "refresh_token") {
    const refresh = unseal<RefreshPayload>(form.get("refresh_token") ?? "", cfg.secret);
    if (refresh?.typ !== "refresh") throw new OAuthError("invalid_grant", "Refresh token is invalid");
    if (clientId && hash(clientId) !== refresh.cid) throw new OAuthError("invalid_grant", "Refresh token was issued to another client");
    let grant: FirebaseGrant;
    try {
      grant = await deps.refreshFirebase(refresh.refreshToken);
    } catch (err) {
      throw new OAuthError("invalid_grant", `Firebase refused the refresh: ${err instanceof Error ? err.message : String(err)}`);
    }
    if (grant.uid !== refresh.uid) throw new OAuthError("invalid_grant", "Refresh token belongs to another user");
    return issueTokens(grant, refresh.cid, cfg);
  }

  throw new OAuthError("unsupported_grant_type", `Unsupported grant_type: ${grantType}`);
}

// ── Resource server ──

export interface McpCaller {
  uid: string;
  idToken: string;
}

export function verifyAccessToken(authorization: string | null, cfg: OAuthConfig): McpCaller | null {
  const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return null;
  const access = unseal<AccessPayload>(token, cfg.secret);
  if (access?.typ !== "access" || access.exp < now(cfg)) return null;
  return { uid: access.uid, idToken: access.idToken };
}
