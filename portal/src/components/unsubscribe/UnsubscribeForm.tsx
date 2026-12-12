"use client";

// The /unsubscribe form (Dec 12, 2026): one email field, one
// button, one action. No account, no password, no "are you sure"
// maze, no pre-ticked anything, no retention offer. The result
// states mirror the API's honest states exactly — including
// "storage unavailable", where NOTHING was recorded and the page
// gives the phone/email route instead of pretending success.
import { useState } from "react";
import Link from "next/link";
import { apiUrl } from "@/lib/apiPath";
import {
  UNSUBSCRIBE_COPY,
  UNSUBSCRIBE_TRANSLATION_REVIEW_NOTE,
  type UnsubscribeLang,
} from "@/lib/unsubscribeCopy";

type FormState =
  | { kind: "idle" }
  | { kind: "submitting" }
  | { kind: "invalid" }
  | { kind: "recorded"; email: string }
  | { kind: "already"; email: string }
  | { kind: "unavailable" };

const LANG_LABELS: Record<UnsubscribeLang, string> = {
  en: "English",
  es: "Español",
  ht: "Kreyòl Ayisyen",
};

export default function UnsubscribeForm({
  initialEmail,
  lang,
}: {
  initialEmail: string;
  lang: UnsubscribeLang;
}) {
  const copy = UNSUBSCRIBE_COPY[lang];
  const [email, setEmail] = useState(initialEmail);
  const [state, setState] = useState<FormState>({ kind: "idle" });

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (state.kind === "submitting") return;
    setState({ kind: "submitting" });
    try {
      const res = await fetch(apiUrl("/api/unsubscribe"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, source: "unsubscribe_page" }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        status?: string;
      };
      if (data.status === "recorded") {
        setState({ kind: "recorded", email: email.trim() });
      } else if (data.status === "already_recorded") {
        setState({ kind: "already", email: email.trim() });
      } else if (data.status === "invalid_email" || data.status === "invalid") {
        setState({ kind: "invalid" });
      } else {
        // storage_unavailable, not_configured, or anything
        // unexpected: honest fallback, never a fake success.
        setState({ kind: "unavailable" });
      }
    } catch {
      setState({ kind: "unavailable" });
    }
  }

  const done = state.kind === "recorded" || state.kind === "already";

  return (
    <div>
      <nav aria-label="Language" className="mb-4 flex gap-3 text-sm">
        {(Object.keys(LANG_LABELS) as UnsubscribeLang[]).map((code) => (
          <Link
            key={code}
            href={`/unsubscribe?lang=${code}`}
            className={
              code === lang
                ? "font-semibold text-slate-900 underline"
                : "text-slate-500 hover:text-slate-800"
            }
          >
            {LANG_LABELS[code]}
          </Link>
        ))}
      </nav>

      <h1 className="text-2xl font-bold">{copy.title}</h1>
      <p className="mt-2 text-sm text-slate-600">{copy.intro}</p>
      {UNSUBSCRIBE_TRANSLATION_REVIEW_NOTE[lang] ? (
        <p className="mt-2 text-xs italic text-slate-500">
          {UNSUBSCRIBE_TRANSLATION_REVIEW_NOTE[lang]}
        </p>
      ) : null}

      {done ? (
        <div
          role="status"
          className="mt-6 rounded border border-emerald-300 bg-emerald-50 p-4"
        >
          <h2 className="font-semibold text-emerald-900">
            {state.kind === "recorded" ? copy.successTitle : copy.alreadyTitle}
          </h2>
          <p className="mt-1 text-sm text-emerald-900">
            {state.kind === "recorded"
              ? copy.successBody.replace("{email}", state.email)
              : copy.alreadyBody}
          </p>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="mt-6 max-w-md">
          <label htmlFor="unsubscribe-email" className="text-sm font-medium">
            {copy.emailLabel}
          </label>
          <input
            id="unsubscribe-email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1 w-full rounded border border-slate-300 px-3 py-2"
          />
          {state.kind === "invalid" ? (
            <p role="alert" className="mt-2 text-sm text-red-700">
              {copy.invalidEmail}
            </p>
          ) : null}
          {state.kind === "unavailable" ? (
            <div
              role="alert"
              className="mt-3 rounded border border-amber-400 bg-amber-50 p-3 text-sm text-amber-900"
            >
              <p className="font-semibold">{copy.unavailableTitle}</p>
              <p className="mt-1">{copy.unavailableBody}</p>
            </div>
          ) : null}
          <button
            type="submit"
            disabled={state.kind === "submitting"}
            className="mt-4 rounded bg-slate-900 px-4 py-2 font-semibold text-white disabled:opacity-60"
          >
            {state.kind === "submitting" ? copy.submitting : copy.confirmButton}
          </button>
        </form>
      )}

      <p className="mt-6 text-sm text-slate-600">{copy.caseMailNote}</p>
      <p className="mt-4 text-sm">
        <Link href="/" className="text-slate-700 underline">
          {copy.backHome}
        </Link>
      </p>
    </div>
  );
}
