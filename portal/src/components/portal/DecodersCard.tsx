// DecodersCard — entry point for the two "decoder" services
// (Dec 10, 2026 locks):
//   - Notice Explainer: $39 per notice, members included. The live
//     surface is the USCIS Letter Reader at /letter-reader — the
//     client uploads a photo of the letter and a human-checked
//     plain-language explanation comes back.
//   - RFE Decoder: $39, members included, and the $39 is fully
//     credited toward RFE response help ($50 / $150 / $250). The
//     guided RFE flow lives at /rfe.
// Prices here are the Dec 10 locks stated for these services — they
// are written out in this card, never imported from a price table
// this card does not own. The RFE deadline note is general
// information only, not legal advice and not a deadline computed
// for any real case.
import Link from "next/link";

export default function DecodersCard() {
  return (
    <section
      aria-labelledby="decoders-heading"
      className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
    >
      <h2 id="decoders-heading" className="text-base font-semibold">
        Got a letter you don&apos;t understand? Decode it
      </h2>
      <p className="mt-1 text-sm text-slate-600">
        USCIS letters are written in government language. These two
        services turn a letter into plain words: what it is, what it
        asks for, and what happens next.
      </p>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div className="rounded border border-slate-200 bg-slate-50 p-3">
          <h3 className="text-sm font-semibold">Notice Explainer</h3>
          <p className="mt-1 text-sm text-slate-700">
            Photograph or upload any USCIS notice and get a
            plain-language explanation of what it means and what to do
            — checked by a human before it is sent to you.
          </p>
          <p className="mt-2 text-sm font-semibold">
            $39 per notice · Included for members
          </p>
          <Link
            href="/letter-reader"
            className="mt-2 inline-block rounded bg-slate-900 px-3 py-2 text-sm font-semibold text-white"
          >
            Explain my notice →
          </Link>
        </div>

        <div className="rounded border border-slate-200 bg-slate-50 p-3">
          <h3 className="text-sm font-semibold">RFE Decoder</h3>
          <p className="mt-1 text-sm text-slate-700">
            A Request for Evidence (RFE) lists exactly what USCIS
            still needs. The decoder breaks your RFE down item by
            item, in plain language, so you know what to gather.
          </p>
          <p className="mt-2 text-sm font-semibold">
            $39 · Included for members
          </p>
          <p className="mt-1 text-xs text-slate-600">
            The $39 is fully credited toward RFE response help
            ($50 / $150 / $250) if you ask us to help you answer it.
          </p>
          <Link
            href="/rfe"
            className="mt-2 inline-block rounded bg-slate-900 px-3 py-2 text-sm font-semibold text-white"
          >
            Decode my RFE →
          </Link>
        </div>
      </div>

      <p className="mt-3 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
        <strong>RFE deadline warning (general information):</strong>{" "}
        an RFE gives you one deadline — at most 12 weeks — and USCIS
        does not extend it. If you cannot send everything, a partial
        response is treated as asking USCIS to decide on what it has.
        The deadline that counts is the one printed on your letter —
        if you have an RFE, start right away.
      </p>
    </section>
  );
}
