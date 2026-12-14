import type { FirebaseGrant } from "./oauth";

// Talks to Firebase Auth's REST API with the web app's public API key: verifies an ID token and
// trades a refresh token for a fresh ID token. Points at the Auth emulator in emulator mode.

const useEmulator = () => process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATOR === "true";
const apiKey = () => (useEmulator() ? "demo-emulator-key" : process.env.NEXT_PUBLIC_FIREBASE_API_KEY);

function host(service: "identitytoolkit" | "securetoken"): string {
  return useEmulator() ? `http://localhost:9099/${service}.googleapis.com` : `https://${service}.googleapis.com`;
}

async function failure(res: Response, what: string): Promise<Error> {
  const body = await res.text();
  let message = body;
  try {
    message = (JSON.parse(body) as { error?: { message?: string } }).error?.message ?? body;
  } catch {
    // Not an error to surface: a non-JSON body is reported as-is below.
  }
  return new Error(`${what} failed (${res.status}): ${message}`);
}

export async function lookupUid(idToken: string): Promise<string> {
  if (!apiKey()) throw new Error("NEXT_PUBLIC_FIREBASE_API_KEY is not configured on the server");
  const res = await fetch(`${host("identitytoolkit")}/v1/accounts:lookup?key=${apiKey()}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ idToken }),
  });
  if (!res.ok) throw await failure(res, "Firebase sign-in check");
  const data = (await res.json()) as { users?: { localId?: string }[] };
  const uid = data.users?.[0]?.localId;
  if (!uid) throw new Error("Firebase sign-in check returned no user");
  return uid;
}

export async function refreshFirebase(refreshToken: string): Promise<FirebaseGrant> {
  if (!apiKey()) throw new Error("NEXT_PUBLIC_FIREBASE_API_KEY is not configured on the server");
  const res = await fetch(`${host("securetoken")}/v1/token?key=${apiKey()}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: refreshToken }).toString(),
  });
  if (!res.ok) throw await failure(res, "Firebase token refresh");
  const data = (await res.json()) as { id_token: string; refresh_token: string; user_id: string };
  return { uid: data.user_id, idToken: data.id_token, refreshToken: data.refresh_token };
}
