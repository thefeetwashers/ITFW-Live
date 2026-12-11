// "Checked by a human" stamp (Dec 11, 2026 — Frontend Phase 2).
//
// Shown wherever the client portal presents a document or case
// item as approved / accepted / reviewed: a human — not only a
// program — checked it. The reviewer's first name is shown ONLY
// when the caller passes one from real data (the case's assigned
// professional, from the case record). With no name in the data,
// the stamp renders without one — a name is never invented to
// fill the space.

export default function HumanCheckedStamp({
  reviewerName,
}: {
  /** Reviewer's first name, from the case/profile data — or
   *  null/omitted when the data carries no reviewer identity. */
  reviewerName?: string | null;
}) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-green-100 px-2 py-0.5 text-xs font-semibold text-green-900">
      <span aria-hidden="true">✓</span> Checked by a human
      {reviewerName ? ` — ${reviewerName}` : ""}
    </span>
  );
}
