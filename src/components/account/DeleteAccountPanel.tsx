"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Loader2 } from "lucide-react";
import { useAuth } from "@/context/AuthContext";

/**
 * /delete-account/'s own part: the account signed in here, and its Delete my account; to someone signed out, the
 * sign-in, which brings them back to this page. Asked in the page's own window (never the browser's confirm), then
 * POST /api/account/delete/ with the confirmation (lib/account-deletion.ts).
 */
export function DeleteAccountPanel() {
  const { user, loading, logout } = useAuth();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/account/delete/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ confirm: "DELETE" }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(json.error ?? "Your account was not deleted. Please try again.");
        return;
      }
      setAsking(false);
      setDone(true);
      // The server has cleared the cookie and every session; this drops the account from the page's own memory too.
      await logout();
    } catch {
      setError("Could not reach AFFHAN. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  let body: React.ReactNode;
  if (done) {
    body = (
      <div className="flex items-start gap-3">
        <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
        <div>
          <p className="font-semibold text-slate-900">Your account has been deleted.</p>
          <p className="mt-1">You have been signed out everywhere. Thank you for using AFFHAN.</p>
          <Link href="/" className="mt-3 inline-block font-semibold text-[#245B6D] hover:text-[#19414e]">
            Back to the homepage
          </Link>
        </div>
      </div>
    );
  } else if (loading) {
    body = (
      <div className="flex items-center gap-2 text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" /> Checking whether you are signed in…
      </div>
    );
  } else if (!user) {
    body = (
      <>
        <p>Sign in to the account you want to delete, and you will come back to this page to delete it.</p>
        <Link
          href="/login/?redirect=/delete-account/"
          className="inline-flex h-11 items-center justify-center rounded-xl bg-[#176579] px-6 text-sm font-semibold text-white transition-colors hover:bg-[#10505F]"
        >
          Sign in
        </Link>
      </>
    );
  } else {
    body = (
      <>
        <p>
          You are signed in as <span className="font-semibold text-slate-900">{user.email ?? user.name}</span>. Deleting this account can&apos;t be
          undone.
        </p>
        <button
          type="button"
          onClick={() => {
            setError(null);
            setAsking(true);
          }}
          className="inline-flex h-11 items-center justify-center rounded-xl bg-red-600 px-6 text-sm font-semibold text-white transition-colors hover:bg-red-700 cursor-pointer"
        >
          Delete my account
        </button>
      </>
    );
  }

  return (
    <section className="legal-section liquid-glass-card p-6 md:p-8">
      <h2 className="legal-head text-lg md:text-xl font-bold text-slate-900 tracking-tight mb-4">Delete it here</h2>
      <div className="space-y-4 text-slate-600 leading-relaxed text-sm md:text-base">{body}</div>
      {asking && user && <ConfirmDelete name={user.email ?? user.name} busy={busy} error={error} onCancel={() => setAsking(false)} onConfirm={() => void remove()} />}
    </section>
  );
}

/** The page's own question before the delete: what goes, Cancel first. Escape or a press beside it is Cancel. */
function ConfirmDelete({ name, busy, error, onCancel, onConfirm }: { name: string; busy: boolean; error: string | null; onCancel: () => void; onConfirm: () => void }) {
  const cancel = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    cancel.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onCancel]);

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-slate-900/50 p-4" onClick={() => !busy && onCancel()}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-account-title"
        className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 id="delete-account-title" className="text-lg font-bold text-slate-900">
          Delete your AFFHAN account?
        </h3>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          <span className="font-semibold text-slate-900">{name}</span>, your saved and recently viewed products, and your sign-ins on every device are
          deleted at once. Quote requests you have sent stay with our team. This can&apos;t be undone.
        </p>
        {error && (
          <p role="alert" className="mt-4 rounded-xl bg-red-50 px-4 py-2.5 text-[13px] text-red-700">
            {error}
          </p>
        )}
        <div className="mt-6 flex justify-end gap-3">
          <button
            ref={cancel}
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="h-10 rounded-xl border border-slate-200 px-5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-red-600 px-5 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60 cursor-pointer"
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            Delete account
          </button>
        </div>
      </div>
    </div>
  );
}
