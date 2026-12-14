// @vitest-environment node
import { describe, it, expect } from "vitest";
import { seal, unseal } from "../token-crypto";

const SECRET = "test-secret-that-is-long-enough-0123456789";

describe("seal / unseal", () => {
  it("round-trips a payload", () => {
    const token = seal({ typ: "access", uid: "u1" }, SECRET);
    expect(unseal(token, SECRET)).toEqual({ typ: "access", uid: "u1" });
  });

  it("produces URL-safe tokens", () => {
    const token = seal({ typ: "x", data: "?".repeat(200) }, SECRET);
    expect(token).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it("never produces the same token twice for one payload", () => {
    expect(seal({ a: 1 }, SECRET)).not.toBe(seal({ a: 1 }, SECRET));
  });

  it("rejects a token sealed with another secret", () => {
    const token = seal({ typ: "access" }, SECRET);
    expect(unseal(token, "another-secret-that-is-long-enough-xyz")).toBeNull();
  });

  it("rejects a tampered token", () => {
    const token = seal({ typ: "access", uid: "u1" }, SECRET);
    const flipped = token.slice(0, -2) + (token.at(-2) === "A" ? "B" : "A") + token.at(-1);
    expect(unseal(flipped, SECRET)).toBeNull();
  });

  it("rejects garbage", () => {
    expect(unseal("not-a-token", SECRET)).toBeNull();
    expect(unseal("", SECRET)).toBeNull();
  });

  it("refuses a short secret", () => {
    expect(() => seal({}, "short")).toThrow(/MCP_TOKEN_SECRET/);
  });
});
