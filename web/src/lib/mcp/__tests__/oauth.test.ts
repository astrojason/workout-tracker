// @vitest-environment node
import { describe, it, expect, vi } from "vitest";
import { createHash } from "node:crypto";
import {
  OAuthError, authServerMetadata, completeAuthorization, exchangeToken, protectedResourceMetadata,
  registerClient, validateAuthorizeRequest, verifyAccessToken, type OAuthConfig,
} from "../oauth";

const ORIGIN = "https://workout.example.com";
const REDIRECT = "https://claude.ai/api/mcp/auth_callback";
const VERIFIER = "a-very-long-pkce-verifier-string-0123456789-abcdefghijklmnop";
const CHALLENGE = createHash("sha256").update(VERIFIER).digest("base64url");

function fakeJwt(expSeconds: number): string {
  const enc = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  return `${enc({ alg: "RS256" })}.${enc({ exp: expSeconds, user_id: "u1" })}.sig`;
}

let clock = 1_800_000_000_000;
const cfg: OAuthConfig = { secret: "s".repeat(40), origin: ORIGIN, now: () => clock };

function register() {
  return registerClient({ redirect_uris: [REDIRECT], client_name: "Claude" }, cfg);
}

function authorizeParams(clientId: string, extra: Record<string, string> = {}) {
  return new URLSearchParams({
    client_id: clientId, redirect_uri: REDIRECT, response_type: "code", code_challenge: CHALLENGE,
    code_challenge_method: "S256", state: "xyz", resource: `${ORIGIN}/api/mcp`, ...extra,
  });
}

async function codeFor(clientId: string, idToken = fakeJwt(clock / 1000 + 3600)) {
  const lookupUid = vi.fn().mockResolvedValue("u1");
  const redirect = await completeAuthorization(authorizeParams(clientId), idToken, "fb-refresh", cfg, { lookupUid });
  return { url: new URL(redirect), lookupUid };
}

describe("metadata", () => {
  it("points the protected resource at this origin's authorization server", () => {
    expect(protectedResourceMetadata(ORIGIN)).toMatchObject({ resource: `${ORIGIN}/api/mcp`, authorization_servers: [ORIGIN] });
  });
  it("advertises PKCE S256, public clients and registration", () => {
    const m = authServerMetadata(ORIGIN);
    expect(m.code_challenge_methods_supported).toEqual(["S256"]);
    expect(m.token_endpoint_auth_methods_supported).toEqual(["none"]);
    expect(m.registration_endpoint).toBe(`${ORIGIN}/api/oauth/register`);
  });
});

describe("registerClient", () => {
  it("registers a Claude redirect URI", () => {
    const c = register();
    expect(c.client_id).toBeTruthy();
    expect(c.redirect_uris).toEqual([REDIRECT]);
    expect(c.token_endpoint_auth_method).toBe("none");
  });
  it("allows claude.com and subdomains", () => {
    expect(() => registerClient({ redirect_uris: ["https://app.claude.com/cb"] }, cfg)).not.toThrow();
  });
  it("refuses redirect URIs on other hosts", () => {
    expect(() => registerClient({ redirect_uris: ["https://evil.example/cb"] }, cfg)).toThrow(OAuthError);
    expect(() => registerClient({ redirect_uris: ["https://claude.ai.evil.example/cb"] }, cfg)).toThrow(OAuthError);
    expect(() => registerClient({ redirect_uris: ["http://claude.ai/cb"] }, cfg)).toThrow(OAuthError);
  });
  it("honours a configured host list", () => {
    const local = { ...cfg, allowedRedirectHosts: ["localhost"] };
    expect(() => registerClient({ redirect_uris: ["http://localhost:6274/cb"] }, local)).not.toThrow();
  });
  it("requires redirect_uris", () => {
    expect(() => registerClient({}, cfg)).toThrow(/redirect_uris/);
  });
});

describe("validateAuthorizeRequest", () => {
  it("accepts a well-formed request and reports who is asking", () => {
    const req = validateAuthorizeRequest(authorizeParams(register().client_id), cfg);
    expect(req).toMatchObject({ clientName: "Claude", redirectHost: "claude.ai", state: "xyz" });
  });
  it("rejects an unknown client", () => {
    expect(() => validateAuthorizeRequest(authorizeParams("bogus"), cfg)).toThrow(/Unknown client/);
  });
  it("rejects a redirect URI the client did not register", () => {
    const params = authorizeParams(register().client_id, { redirect_uri: "https://claude.ai/other" });
    expect(() => validateAuthorizeRequest(params, cfg)).toThrow(/redirect_uri/);
  });
  it("requires PKCE S256", () => {
    const params = authorizeParams(register().client_id, { code_challenge_method: "plain" });
    expect(() => validateAuthorizeRequest(params, cfg)).toThrow(/PKCE/);
  });
  it("rejects a resource other than this server", () => {
    const params = authorizeParams(register().client_id, { resource: "https://other.example/mcp" });
    expect(() => validateAuthorizeRequest(params, cfg)).toThrow(/resource/);
  });
});

describe("completeAuthorization + exchangeToken", () => {
  it("verifies the Firebase token and redirects with a code, state and issuer", async () => {
    const { url, lookupUid } = await codeFor(register().client_id);
    expect(lookupUid).toHaveBeenCalled();
    expect(url.origin + url.pathname).toBe(REDIRECT);
    expect(url.searchParams.get("state")).toBe("xyz");
    expect(url.searchParams.get("iss")).toBe(ORIGIN);
    expect(url.searchParams.get("code")).toBeTruthy();
  });

  it("refuses to authorize without a Firebase sign-in", async () => {
    const client = register();
    await expect(completeAuthorization(authorizeParams(client.client_id), "", "", cfg, { lookupUid: vi.fn() }))
      .rejects.toThrow(/Sign in/);
  });

  it("exchanges the code for tokens that identify the user", async () => {
    const client = register();
    const { url } = await codeFor(client.client_id);
    const tokens = await exchangeToken(new URLSearchParams({
      grant_type: "authorization_code", code: url.searchParams.get("code")!, code_verifier: VERIFIER,
      client_id: client.client_id, redirect_uri: REDIRECT,
    }), cfg, { refreshFirebase: vi.fn() });
    expect(tokens.token_type).toBe("Bearer");
    expect(tokens.expires_in).toBeGreaterThan(0);
    expect(tokens.expires_in).toBeLessThanOrEqual(3600);
    expect(verifyAccessToken(`Bearer ${tokens.access_token}`, cfg)).toMatchObject({ uid: "u1" });
  });

  it("rejects a wrong PKCE verifier", async () => {
    const client = register();
    const { url } = await codeFor(client.client_id);
    await expect(exchangeToken(new URLSearchParams({
      grant_type: "authorization_code", code: url.searchParams.get("code")!, code_verifier: "wrong", client_id: client.client_id,
    }), cfg, { refreshFirebase: vi.fn() })).rejects.toThrow(/PKCE/);
  });

  it("rejects a code presented by another client", async () => {
    const { url } = await codeFor(register().client_id);
    await expect(exchangeToken(new URLSearchParams({
      grant_type: "authorization_code", code: url.searchParams.get("code")!, code_verifier: VERIFIER, client_id: register().client_id,
    }), cfg, { refreshFirebase: vi.fn() })).rejects.toThrow(/another client/);
  });

  it("rejects an expired code", async () => {
    const client = register();
    const { url } = await codeFor(client.client_id);
    clock += 6 * 60 * 1000;
    await expect(exchangeToken(new URLSearchParams({
      grant_type: "authorization_code", code: url.searchParams.get("code")!, code_verifier: VERIFIER, client_id: client.client_id,
    }), cfg, { refreshFirebase: vi.fn() })).rejects.toThrow(/expired/);
  });

  it("refreshes through Firebase and keeps the same user", async () => {
    const client = register();
    const { url } = await codeFor(client.client_id);
    const first = await exchangeToken(new URLSearchParams({
      grant_type: "authorization_code", code: url.searchParams.get("code")!, code_verifier: VERIFIER, client_id: client.client_id,
    }), cfg, { refreshFirebase: vi.fn() });
    clock += 2 * 60 * 60 * 1000;
    expect(verifyAccessToken(`Bearer ${first.access_token}`, cfg)).toBeNull(); // expired

    const refreshFirebase = vi.fn().mockResolvedValue({ uid: "u1", idToken: fakeJwt(clock / 1000 + 3600), refreshToken: "fb-refresh-2" });
    const second = await exchangeToken(new URLSearchParams({
      grant_type: "refresh_token", refresh_token: first.refresh_token, client_id: client.client_id,
    }), cfg, { refreshFirebase });
    expect(refreshFirebase).toHaveBeenCalledWith("fb-refresh");
    expect(verifyAccessToken(`Bearer ${second.access_token}`, cfg)).toMatchObject({ uid: "u1" });
  });

  it("reports a Firebase refusal as invalid_grant", async () => {
    const client = register();
    const { url } = await codeFor(client.client_id);
    const first = await exchangeToken(new URLSearchParams({
      grant_type: "authorization_code", code: url.searchParams.get("code")!, code_verifier: VERIFIER, client_id: client.client_id,
    }), cfg, { refreshFirebase: vi.fn() });
    const err = await exchangeToken(new URLSearchParams({ grant_type: "refresh_token", refresh_token: first.refresh_token }), cfg, {
      refreshFirebase: vi.fn().mockRejectedValue(new Error("TOKEN_EXPIRED")),
    }).catch((e) => e);
    expect(err).toBeInstanceOf(OAuthError);
    expect(err.code).toBe("invalid_grant");
    expect(err.message).toMatch(/TOKEN_EXPIRED/);
  });

  it("does not accept a refresh token or code as an access token", async () => {
    const client = register();
    const { url } = await codeFor(client.client_id);
    expect(verifyAccessToken(`Bearer ${url.searchParams.get("code")}`, cfg)).toBeNull();
    expect(verifyAccessToken(`Bearer ${client.client_id}`, cfg)).toBeNull();
    expect(verifyAccessToken(null, cfg)).toBeNull();
  });
});
