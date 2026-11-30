// RoleNotice — one-shot banner for role-gate redirects.
//
// A role-gated page (e.g. the Legal Back Office) that turns a user
// away sets sessionStorage "itfw-role-notice" to the honest reason
// and redirects. The destination page renders this component, which
// reads the note once, shows it, and clears it — so the message
// appears exactly once and never survives a reload or a bookmark.
// Nothing here is a permission: it only displays a message.
"use client";

import { useEffect, useState } from "react";

export const ROLE_NOTICE_KEY = "itfw-role-notice";

export function setRoleNotice(message: string) {
  try {
    sessionStorage.setItem(ROLE_NOTICE_KEY, message);
  } catch {
    // Storage unavailable — the redirect still happens; the message is lost, not the gate.
  }
}

export default function RoleNotice() {
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    try {
      const stored = sessionStorage.getItem(ROLE_NOTICE_KEY);
      if (stored) {
        sessionStorage.removeItem(ROLE_NOTICE_KEY);
        setNotice(stored);
      }
    } catch {
      // Storage unavailable — no notice to show.
    }
  }, []);

  if (!notice) return null;

  return (
    <p
      role="status"
      className="mb-4 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900"
    >
      {notice}
    </p>
  );
}
