// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { handleMcpRequest } from "../server";
import { seal } from "../token-crypto";

const SECRET = "x".repeat(40);
const URL_ = "https://workout.example.com/api/mcp";

function rpc(body: unknown, token?: string) {
  return new Request(URL_, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
}

describe("POST /api/mcp", () => {
  beforeEach(() => {
    vi.stubEnv("MCP_TOKEN_SECRET", SECRET);
    vi.stubEnv("NEXT_PUBLIC_FIREBASE_PROJECT_ID", "p");
    vi.stubEnv("MCP_PUBLIC_ORIGIN", "");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("answers 401 with where to find the authorization server", async () => {
    const res = await handleMcpRequest(rpc({ jsonrpc: "2.0", id: 1, method: "tools/list" }));
    expect(res.status).toBe(401);
    expect(res.headers.get("WWW-Authenticate")).toContain('resource_metadata="https://workout.example.com/.well-known/oauth-protected-resource/api/mcp"');
  });

  it("rejects an expired access token", async () => {
    const token = seal({ typ: "access", uid: "u1", idToken: "t", exp: Date.now() - 1 }, SECRET);
    expect((await handleMcpRequest(rpc({ jsonrpc: "2.0", id: 1, method: "tools/list" }, token))).status).toBe(401);
  });

  it("says what is missing when the server has no secret", async () => {
    vi.stubEnv("MCP_TOKEN_SECRET", "");
    const res = await handleMcpRequest(rpc({ jsonrpc: "2.0", id: 1, method: "tools/list" }));
    expect(res.status).toBe(500);
    expect((await res.json()).error_description).toMatch(/MCP_TOKEN_SECRET/);
  });

  it("initializes and lists tools for a valid token", async () => {
    const token = seal({ typ: "access", uid: "u1", idToken: "t", exp: Date.now() + 60_000 }, SECRET);
    const init = await handleMcpRequest(rpc({
      jsonrpc: "2.0", id: 1, method: "initialize",
      params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "0" } },
    }, token));
    expect(init.status).toBe(200);
    const initBody = await init.json();
    expect(initBody.result.serverInfo.name).toBe("workout-tracker");
    expect(initBody.result.instructions).toMatch(/Workout Tracker/);

    const list = await handleMcpRequest(rpc({ jsonrpc: "2.0", id: 2, method: "tools/list" }, token));
    const body = await list.json();
    expect(body.result.tools.map((t: { name: string }) => t.name)).toContain("log_workout");
  });
});
