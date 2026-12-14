"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { GoogleAuthProvider, signInWithPopup, signInWithRedirect } from "firebase/auth";
import { auth } from "@/lib/firebase";
import { useAuth } from "@/components/providers/AuthProvider";
import { useError } from "@/components/providers/ErrorProvider";

interface RequestInfo {
  clientName: string;
  redirectHost: string;
  denyUrl: string;
}

async function errorFrom(res: Response): Promise<Error> {
  const text = await res.text();
  try {
    const body = JSON.parse(text) as { error?: string; error_description?: string };
    return new Error(body.error_description ?? body.error ?? text);
  } catch {
    // Not an error to surface: a non-JSON body is reported as-is below.
    return new Error(`${res.status} ${text}`);
  }
}

// The OAuth consent screen for an MCP client (e.g. Claude) connecting to this app. The user signs
// in with the app's own Google login, then allows access; their Firebase tokens go to the server,
// which seals them into an authorization code and sends the browser back to the client.
export function AuthorizeConsent() {
  const query = useSearchParams().toString();
  const { user, loading } = useAuth();
  const { showError } = useError();
  const [info, setInfo] = useState<RequestInfo | null>(null);
  const [requestError, setRequestError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch(`/api/oauth/authorize?${query}`)
      .then(async (res) => {
        if (!res.ok) throw await errorFrom(res);
        setInfo((await res.json()) as RequestInfo);
      })
      .catch((err: unknown) => {
        setRequestError(err instanceof Error ? err.message : String(err));
        showError(err);
      });
  }, [query, showError]);

  async function signIn() {
    try {
      await signInWithPopup(auth, new GoogleAuthProvider());
    } catch (err) {
      const code = (err as { code?: string }).code;
      // In-app browsers (such as a mobile app's sign-in sheet) may refuse popups: use a redirect.
      if (code === "auth/popup-blocked" || code === "auth/operation-not-supported-in-this-environment") {
        try {
          await signInWithRedirect(auth, new GoogleAuthProvider());
        } catch (redirectErr) {
          showError(redirectErr);
        }
        return;
      }
      showError(err);
    }
  }

  async function allow() {
    if (!user) return;
    setBusy(true);
    try {
      const idToken = await user.getIdToken(true);
      const res = await fetch("/api/oauth/authorize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query, idToken, refreshToken: user.refreshToken }),
      });
      if (!res.ok) throw await errorFrom(res);
      const { redirect } = (await res.json()) as { redirect: string };
      window.location.href = redirect;
    } catch (err) {
      setBusy(false);
      showError(err);
    }
  }

  if (requestError) {
    return (
      <main className="flex flex-col items-center justify-center min-h-screen gap-4 p-6 text-center">
        <h1 className="text-2xl font-bold">Can&apos;t connect</h1>
        <p className="text-red-400 max-w-md">{requestError}</p>
      </main>
    );
  }

  if (!info) {
    return <main className="flex items-center justify-center min-h-screen text-gray-400">Loading…</main>;
  }

  return (
    <main className="flex flex-col items-center justify-center min-h-screen gap-6 p-6">
      <h1 className="text-2xl font-bold text-center">Connect {info.clientName} to Workout Tracker</h1>
      <div className="max-w-md text-gray-300 space-y-2 text-sm">
        <p>
          {info.clientName} will be able to read your programs, history, PRs and measurements, log and edit
          workouts, edit your programs, exercise library and gym machines, and delete logged workouts.
        </p>
        <p>
          Access is sent to <span className="font-mono text-white">{info.redirectHost}</span>. Remove the
          connector there to stop using it.
        </p>
      </div>

      {loading ? (
        <p className="text-gray-400">Checking sign-in…</p>
      ) : user ? (
        <>
          <p className="text-sm text-gray-400">Signed in as {user.email ?? user.displayName ?? "your account"}</p>
          <button
            onClick={allow}
            disabled={busy}
            className="w-full max-w-xs px-6 py-3 bg-blue-600 rounded-xl font-semibold hover:bg-blue-500 disabled:opacity-50"
          >
            {busy ? "Connecting…" : "Allow"}
          </button>
        </>
      ) : (
        <button
          onClick={signIn}
          className="w-full max-w-xs px-6 py-3 bg-white text-gray-900 rounded-xl font-semibold hover:bg-gray-100"
        >
          Sign in with Google
        </button>
      )}

      <button
        onClick={() => { window.location.href = info.denyUrl; }}
        className="w-full max-w-xs px-6 py-3 border border-gray-700 rounded-xl text-gray-300 hover:bg-gray-900"
      >
        Deny
      </button>
    </main>
  );
}
