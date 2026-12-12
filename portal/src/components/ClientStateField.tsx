// Client state field — the ONE state question at checkout for
// service orders (Dec 12, 2026, the state geo-gate —
// src/lib/stateGate.ts).
//
// State law decides who may prepare immigration forms for a fee,
// and the rule that controls is the CLIENT's state. Buy surfaces
// that sell a paid preparer service render this field, pass the
// chosen code to /api/checkout as clientState, and mirror the
// gate inline: a Tier 3 state shows the plain explanation (and
// the surface disables its preparer purchase — the server
// refuses it anyway), a Tier 2 state shows the rider notice
// (pending-signature honesty — the rider is drafted, not
// adopted). DIY / Guided DIY / membership surfaces do NOT render
// this field: the unlock rule keeps them open in every state,
// and the server never gates them.
//
// The wording comes from lib/stateGate.ts so the client hears
// one sentence everywhere — here before paying, and in the
// server's refusal if a request ever arrives without the UI.
"use client";

import {
  US_STATES,
  blockMessageForState,
  normalizeStateCode,
  stateTier,
  tier2RiderNotice,
} from "@/lib/stateGate";

export default function ClientStateField({
  value,
  onChange,
  id,
}: {
  /** The chosen state code ("" = not chosen yet). */
  value: string;
  onChange: (code: string) => void;
  /** Unique id prefix (several buy boxes can share a page). */
  id: string;
}) {
  const code = normalizeStateCode(value);
  const tier = code ? stateTier(code) : null;
  return (
    <div className="mt-4">
      <label
        htmlFor={`${id}-client-state`}
        className="text-sm font-semibold"
      >
        What state do you live in?
      </label>
      <p className="mt-0.5 text-xs text-slate-500">
        State law decides who may prepare immigration forms for a
        fee, so we ask once. You can always file your own forms —
        in every state.
      </p>
      <select
        id={`${id}-client-state`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="mt-2 w-full rounded border border-slate-300 bg-white px-3 py-2 text-sm"
      >
        <option value="">Choose your state…</option>
        {US_STATES.map((s) => (
          <option key={s.code} value={s.code}>
            {s.name}
          </option>
        ))}
      </select>
      {tier === 3 && code && (
        <p className="mt-2 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          {blockMessageForState(code)} You can still buy the DIY
          materials and file your own forms, or use our free tools.
        </p>
      )}
      {tier === 2 && code && (
        <p className="mt-2 rounded border border-sky-300 bg-sky-50 px-3 py-2 text-xs text-sky-900">
          {tier2RiderNotice(code)}
        </p>
      )}
    </div>
  );
}

/** True when the chosen state blocks a PREPARER purchase
 *  (Tier 3) — buy surfaces disable their preparer buttons and
 *  say why; DIY stays live. Mirrors the server gate exactly. */
export function stateBlocksPreparer(value: string): boolean {
  const code = normalizeStateCode(value);
  return code != null && stateTier(code) === 3;
}
