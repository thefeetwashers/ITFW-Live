// usePortalLang — the ONE language read for portal inner pages
// (Dec 12, 2026, Final Sweep B item 2).
//
// Reads the signed-in account's preferredLanguage from
// GET /api/me — the same read PortalHomeHeader and
// PreferredLanguagePicker make — and resolves it through
// lib/portalCopy.ts (parsePortalLang). Every wired surface
// (portal home, case workspace, Document Vault, checklist
// states) takes its language from this hook or from the same
// /api/me value, so the client's ONE switch (their stored
// preferred language) drives everything, and English stands
// whenever the read has not landed or cannot be made.
"use client";

import { useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase";
import { apiUrl } from "@/lib/apiPath";
import { parsePortalLang, type PortalLang } from "@/lib/portalCopy";

export function usePortalLang(): PortalLang {
  const [lang, setLang] = useState<PortalLang>("en");
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const sb = getSupabase();
        if (!sb) return;
        const { data } = await sb.auth.getSession();
        const token = data.session?.access_token;
        if (!token) return;
        const res = await fetch(apiUrl("/api/me"), {
          headers: { Authorization: `Bearer ${token}` },
        });
        const out = (await res.json().catch(() => ({}))) as {
          preferredLanguage?: unknown;
        };
        if (!cancelled && res.ok) {
          setLang(parsePortalLang(out?.preferredLanguage));
        }
      } catch {
        // English stands — the surface still works.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  return lang;
}
