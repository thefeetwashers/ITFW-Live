// ClientProfileTab — the complete client profile record
// (Dec 10, 2026 — Addendum 2 item B).
//
// No profile component existed in src/components/client/ before
// this build (only WhatsAppUpdatesOptIn.tsx), so this is a new
// component, not an extension. The profile SHAPE is the record the
// rest of the platform already keys off:
//   * preferredLanguage is accounts.preferred_language — the 7
//     platform codes in lib/i18n.ts (LANGUAGES). That stored value
//     is what lib/notify.ts, the reminder routes and the
//     Missing-Document Autopilot read, so changing it here is the
//     "language follows them" switch (see the statement rendered
//     under the language picker, in the client's CURRENT language).
//   * preferredContactMethod is the channel the detection layer
//     (lib/proactiveDetection.ts) addresses generated alerts to.
//
// PROPS-DRIVEN: the record comes in via `profile` and leaves via
// `onSave`. This component invents no values.
//
// SELF-LOAD (mounted without props, as on /portal): the only
// existing API that identifies the signed-in user is GET /api/me,
// and it returns role / verification status ONLY — no profile
// fields. So the self-load follows the AccessStatus /
// MembershipCreditCard pattern (Supabase session token + fetch)
// to establish the honest states — checking / sign-in needed /
// not connected / signed in — and then shows the BLANK form with
// a plain notice that profile fields are not returned by any API
// yet. Nothing is prefilled, and Save stays disabled until a
// caller passes onSave, because there is no profile save endpoint
// in the portal today. Claiming otherwise would be fake wiring.
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { getSupabase } from "@/lib/supabase";
import { LANGUAGES, type LanguageCode } from "@/lib/i18n";

export type PreferredContactMethod = "email" | "whatsapp" | "sms" | "phone";

export type AlternativeEmailRelationship = "spouse" | "sponsor" | "family";

export interface ClientCaseLink {
  caseId: string;
  label: string;
  href: string;
}

export interface ClientProfileNote {
  id: string;
  text: string;
  /** True = private, preparer-only. False = shared with the
   *  client. Every note carries its own marker — there is no
   *  global default. */
  privatePreparerOnly: boolean;
}

export interface ClientProfile {
  fullName: string;
  phone: string;
  email: string;
  /** A second email that also reaches the client — labelled by
   *  whose it is (spouse / sponsor / family). */
  alternativeEmail: string;
  alternativeEmailRelationship: AlternativeEmailRelationship | "";
  preferredContactMethod: PreferredContactMethod;
  preferredLanguage: LanguageCode;
  timezone: string;
  address: string;
  caseLinks: ClientCaseLink[];
  notes: ClientProfileNote[];
}

export const EMPTY_CLIENT_PROFILE: ClientProfile = {
  fullName: "",
  phone: "",
  email: "",
  alternativeEmail: "",
  alternativeEmailRelationship: "",
  preferredContactMethod: "email",
  preferredLanguage: "en",
  timezone: "",
  address: "",
  caseLinks: [],
  notes: [],
};

/** "Your portal, emails, reminders and messages will use this
 *  language." — rendered in the client's CURRENT preferred
 *  language, all 7 platform codes. Translations for fr / pt / zh /
 *  ar are agent-drafted, same status as the rest of the portal's
 *  non-EN copy (native-speaker review still open); en / es / ht
 *  match the platform's reminder languages. */
export const LANGUAGE_FOLLOWS_STATEMENT: Record<LanguageCode, string> = {
  en: "Your portal, emails, reminders and messages will use this language.",
  es: "Su portal, correos electrónicos, recordatorios y mensajes usarán este idioma.",
  ht: "Pòtay ou, imèl ou, rapèl ou ak mesaj ou yo ap itilize lang sa a.",
  fr: "Votre portail, vos e-mails, vos rappels et vos messages utiliseront cette langue.",
  pt: "Seu portal, e-mails, lembretes e mensagens usarão este idioma.",
  zh: "您的门户、电子邮件、提醒和消息将使用这种语言。",
  ar: "سيستخدم البوابة والبريد الإلكتروني والتذكيرات والرسائل هذه اللغة.",
};

export function languageFollowsStatement(lang: LanguageCode): string {
  return LANGUAGE_FOLLOWS_STATEMENT[lang] ?? LANGUAGE_FOLLOWS_STATEMENT.en;
}

const CONTACT_METHODS: { value: PreferredContactMethod; label: string }[] = [
  { value: "email", label: "Email" },
  { value: "whatsapp", label: "WhatsApp" },
  { value: "sms", label: "SMS (text)" },
  { value: "phone", label: "Phone call" },
];

const ALT_RELATIONSHIPS: { value: AlternativeEmailRelationship; label: string }[] = [
  { value: "spouse", label: "Spouse" },
  { value: "sponsor", label: "Sponsor" },
  { value: "family", label: "Family" },
];

// Suggestions only — the field itself is free text (any IANA zone
// the client types is kept as typed).
const TIMEZONE_SUGGESTIONS = [
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "America/Port-au-Prince",
  "UTC",
];

type LoadState =
  | { kind: "props" }
  | { kind: "checking" }
  | { kind: "no-session" }
  | { kind: "not-configured" }
  | { kind: "signed-in"; role: string };

const inputCls =
  "mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm";
const labelCls = "block text-sm font-medium text-slate-700";

export default function ClientProfileTab({
  profile,
  onSave,
}: {
  /** The client's real profile record, when the caller has one.
   *  Omit for the self-check mount (see header). */
  profile?: ClientProfile;
  /** Persist callback. Omit = saving is not connected, and the
   *  Save button says so instead of pretending. */
  onSave?: (profile: ClientProfile) => void | Promise<void>;
}) {
  const [draft, setDraft] = useState<ClientProfile>(
    profile ?? EMPTY_CLIENT_PROFILE
  );
  const [load, setLoad] = useState<LoadState>(
    profile ? { kind: "props" } : { kind: "checking" }
  );
  const [saving, setSaving] = useState(false);
  const [saveNote, setSaveNote] = useState<string | null>(null);
  const [newCaseLabel, setNewCaseLabel] = useState("");
  const [newCaseHref, setNewCaseHref] = useState("");

  // A caller-supplied record arriving after mount replaces the
  // draft wholesale — the record is the caller's, not local state.
  useEffect(() => {
    if (profile) {
      setDraft(profile);
      setLoad({ kind: "props" });
    }
  }, [profile]);

  // Self-check only when no record was supplied: GET /api/me with
  // the session token, exactly like MembershipCreditCard. /api/me
  // returns no profile fields (see header), so a successful check
  // only proves sign-in — the form stays blank and unprefilled.
  useEffect(() => {
    if (profile) return;
    let cancelled = false;
    async function check() {
      const sb = getSupabase();
      if (!sb) {
        if (!cancelled) setLoad({ kind: "not-configured" });
        return;
      }
      const { data } = await sb.auth.getSession();
      const token = data.session?.access_token;
      if (!token) {
        if (!cancelled) setLoad({ kind: "no-session" });
        return;
      }
      try {
        const res = await fetch("/api/me", {
          headers: { Authorization: `Bearer ${token}` },
        });
        const body = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          role?: string;
        };
        if (cancelled) return;
        if (res.status === 501) {
          setLoad({ kind: "not-configured" });
          return;
        }
        if (!res.ok || !body.ok) {
          setLoad({ kind: "no-session" });
          return;
        }
        setLoad({
          kind: "signed-in",
          role: typeof body.role === "string" ? body.role : "client",
        });
      } catch {
        if (!cancelled) setLoad({ kind: "not-configured" });
      }
    }
    void check();
    return () => {
      cancelled = true;
    };
  }, [profile]);

  const set = <K extends keyof ClientProfile>(key: K, value: ClientProfile[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));

  const updateNote = (id: string, patch: Partial<ClientProfileNote>) =>
    setDraft((d) => ({
      ...d,
      notes: d.notes.map((n) => (n.id === id ? { ...n, ...patch } : n)),
    }));

  async function handleSave() {
    if (!onSave) return;
    setSaving(true);
    setSaveNote(null);
    try {
      await onSave(draft);
      setSaveNote("Saved.");
    } catch {
      setSaveNote("Saving failed — your changes were not stored. Try again.");
    } finally {
      setSaving(false);
    }
  }

  const lang = draft.preferredLanguage;

  return (
    <section
      aria-labelledby="client-profile-heading"
      className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
    >
      <h2 id="client-profile-heading" className="text-base font-semibold">
        My profile
      </h2>
      <p className="mt-1 text-sm text-slate-600">
        Your complete profile record — contact details, preferred
        language, your cases and notes. Your preparer uses this to
        reach you the way you asked, in the language you asked for.
      </p>

      <div className="mt-3">
        {load.kind === "checking" && (
          <p className="text-sm text-slate-600">Checking your sign-in…</p>
        )}
        {load.kind === "no-session" && (
          <p className="rounded border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-700">
            Sign in to see and update your profile.{" "}
            <Link href="/login" className="font-semibold text-blue-700 underline">
              Sign in →
            </Link>
          </p>
        )}
        {load.kind === "not-configured" && (
          <p className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            Profile records are not connected yet, so your saved
            profile cannot be loaded here. Nothing below is prefilled
            and nothing is claimed as saved.
          </p>
        )}
        {load.kind === "signed-in" && (
          <p className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            You are signed in (role: {load.role}), but no profile API
            returns your saved profile fields yet — the form below is
            blank on purpose, not prefilled with guesses. Saving is
            not connected until a profile save endpoint exists.
          </p>
        )}
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <label className={labelCls} htmlFor="profile-full-name">
            Full name
          </label>
          <input
            id="profile-full-name"
            className={inputCls}
            value={draft.fullName}
            onChange={(e) => set("fullName", e.target.value)}
            autoComplete="name"
          />
        </div>
        <div>
          <label className={labelCls} htmlFor="profile-phone">
            Phone
          </label>
          <input
            id="profile-phone"
            className={inputCls}
            value={draft.phone}
            onChange={(e) => set("phone", e.target.value)}
            autoComplete="tel"
          />
        </div>
        <div>
          <label className={labelCls} htmlFor="profile-email">
            Email
          </label>
          <input
            id="profile-email"
            type="email"
            className={inputCls}
            value={draft.email}
            onChange={(e) => set("email", e.target.value)}
            autoComplete="email"
          />
        </div>
        <div>
          <label className={labelCls} htmlFor="profile-alt-email">
            Alternative email (spouse / sponsor / family)
          </label>
          <div className="flex gap-2">
            <input
              id="profile-alt-email"
              type="email"
              className={inputCls}
              value={draft.alternativeEmail}
              onChange={(e) => set("alternativeEmail", e.target.value)}
            />
            <select
              aria-label="Whose alternative email is this?"
              className="mt-1 rounded border border-slate-300 px-2 py-2 text-sm"
              value={draft.alternativeEmailRelationship}
              onChange={(e) =>
                set(
                  "alternativeEmailRelationship",
                  e.target.value as ClientProfile["alternativeEmailRelationship"]
                )
              }
            >
              <option value="">Whose?</option>
              {ALT_RELATIONSHIPS.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <label className={labelCls} htmlFor="profile-contact-method">
            Preferred contact method
          </label>
          <select
            id="profile-contact-method"
            className={inputCls}
            value={draft.preferredContactMethod}
            onChange={(e) =>
              set(
                "preferredContactMethod",
                e.target.value as PreferredContactMethod
              )
            }
          >
            {CONTACT_METHODS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelCls} htmlFor="profile-timezone">
            Timezone
          </label>
          <input
            id="profile-timezone"
            className={inputCls}
            value={draft.timezone}
            onChange={(e) => set("timezone", e.target.value)}
            list="profile-timezone-suggestions"
            placeholder="e.g. America/New_York"
          />
          <datalist id="profile-timezone-suggestions">
            {TIMEZONE_SUGGESTIONS.map((tz) => (
              <option key={tz} value={tz} />
            ))}
          </datalist>
        </div>
      </div>

      <div className="mt-4">
        <label className={labelCls} htmlFor="profile-language">
          Preferred language
        </label>
        <select
          id="profile-language"
          className={inputCls}
          value={lang}
          onChange={(e) => set("preferredLanguage", e.target.value as LanguageCode)}
        >
          {LANGUAGES.map((l) => (
            <option key={l.code} value={l.code}>
              {l.native} ({l.label})
            </option>
          ))}
        </select>
        {/* The language-follows-them statement, in the client's
            CURRENT preferred language (the one selected above). */}
        <p
          className="mt-2 rounded border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-900"
          lang={lang}
          dir={lang === "ar" ? "rtl" : undefined}
        >
          {languageFollowsStatement(lang)}
        </p>
      </div>

      <div className="mt-4">
        <label className={labelCls} htmlFor="profile-address">
          Address
        </label>
        <textarea
          id="profile-address"
          className={inputCls}
          rows={2}
          value={draft.address}
          onChange={(e) => set("address", e.target.value)}
          autoComplete="street-address"
        />
      </div>

      <div className="mt-4">
        <h3 className="text-sm font-semibold">Your cases</h3>
        {draft.caseLinks.length === 0 ? (
          <p className="mt-1 text-sm text-slate-600">
            No cases are linked to this profile record yet.
          </p>
        ) : (
          <ul className="mt-1 space-y-1">
            {draft.caseLinks.map((c) => (
              <li key={c.caseId} className="flex items-center gap-2 text-sm">
                <Link href={c.href} className="font-medium text-blue-700 underline">
                  {c.label}
                </Link>
                <button
                  type="button"
                  className="text-xs text-slate-500 underline"
                  onClick={() =>
                    set(
                      "caseLinks",
                      draft.caseLinks.filter((x) => x.caseId !== c.caseId)
                    )
                  }
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-2 flex flex-wrap gap-2">
          <input
            aria-label="Case label"
            className="rounded border border-slate-300 px-3 py-2 text-sm"
            placeholder="Case label"
            value={newCaseLabel}
            onChange={(e) => setNewCaseLabel(e.target.value)}
          />
          <input
            aria-label="Case link"
            className="rounded border border-slate-300 px-3 py-2 text-sm"
            placeholder="/portal/…"
            value={newCaseHref}
            onChange={(e) => setNewCaseHref(e.target.value)}
          />
          <button
            type="button"
            className="rounded bg-slate-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-40"
            disabled={!newCaseLabel.trim() || !newCaseHref.trim()}
            onClick={() => {
              set("caseLinks", [
                ...draft.caseLinks,
                {
                  caseId: `case-${draft.caseLinks.length + 1}-${newCaseHref.trim()}`,
                  label: newCaseLabel.trim(),
                  href: newCaseHref.trim(),
                },
              ]);
              setNewCaseLabel("");
              setNewCaseHref("");
            }}
          >
            Add case link
          </button>
        </div>
      </div>

      <div className="mt-4">
        <h3 className="text-sm font-semibold">Notes</h3>
        <p className="mt-1 text-xs text-slate-500">
          Each note carries its own privacy marker: turn on
          “Private — preparer only” for a note the client should not
          see; leave it off for a note shared with the client.
        </p>
        {draft.notes.length === 0 ? (
          <p className="mt-1 text-sm text-slate-600">No notes yet.</p>
        ) : (
          <ul className="mt-2 space-y-3">
            {draft.notes.map((note) => (
              <li
                key={note.id}
                className="rounded border border-slate-200 bg-slate-50 px-3 py-2"
              >
                <textarea
                  aria-label="Note text"
                  className="w-full rounded border border-slate-300 px-3 py-2 text-sm"
                  rows={2}
                  value={note.text}
                  onChange={(e) => updateNote(note.id, { text: e.target.value })}
                />
                <div className="mt-2 flex flex-wrap items-center gap-3">
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={note.privatePreparerOnly}
                      onChange={(e) =>
                        updateNote(note.id, {
                          privatePreparerOnly: e.target.checked,
                        })
                      }
                    />
                    Private — preparer only
                  </label>
                  <span
                    className={
                      note.privatePreparerOnly
                        ? "rounded bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900"
                        : "rounded bg-green-100 px-2 py-0.5 text-xs font-semibold text-green-900"
                    }
                  >
                    {note.privatePreparerOnly
                      ? "Preparer only — not shown to the client"
                      : "Shared with the client"}
                  </span>
                  <button
                    type="button"
                    className="text-xs text-slate-500 underline"
                    onClick={() =>
                      set(
                        "notes",
                        draft.notes.filter((n) => n.id !== note.id)
                      )
                    }
                  >
                    Remove note
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
        <button
          type="button"
          className="mt-2 rounded bg-slate-900 px-3 py-2 text-sm font-semibold text-white"
          onClick={() =>
            set("notes", [
              ...draft.notes,
              {
                id: `note-${Date.now()}`,
                text: "",
                privatePreparerOnly: false,
              },
            ])
          }
        >
          Add note
        </button>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          className="rounded bg-blue-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40"
          disabled={!onSave || saving}
          onClick={() => void handleSave()}
        >
          {saving ? "Saving…" : "Save profile"}
        </button>
        {!onSave && (
          <p className="text-sm text-slate-600">
            Saving is not connected yet — no profile save endpoint
            exists in the portal today, so changes made here are not
            stored. Nothing is saved silently.
          </p>
        )}
        {saveNote && <p className="text-sm text-slate-700">{saveNote}</p>}
      </div>
    </section>
  );
}
