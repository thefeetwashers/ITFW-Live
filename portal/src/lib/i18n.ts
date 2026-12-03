// 7 languages, matching the live site and accounts.preferred_language.
export const LANGUAGES = [
  { code: "en", label: "English", native: "English" },
  { code: "es", label: "Spanish", native: "Español" },
  { code: "ht", label: "Haitian Creole", native: "Kreyòl Ayisyen" },
  { code: "fr", label: "French", native: "Français" },
  { code: "pt", label: "Portuguese", native: "Português" },
  { code: "zh", label: "Chinese", native: "中文" },
  { code: "ar", label: "Arabic", native: "العربية", rtl: true },
] as const;

export type LanguageCode = (typeof LANGUAGES)[number]["code"];

/** Native label for a language code ("Español", "Kreyòl Ayisyen").
 *  Falls back to the code itself for an unknown code — never throws,
 *  never invents a label. Used for directory display ("English ·
 *  Español"), never raw codes. */
export function nativeLanguageLabel(code: string): string {
  return LANGUAGES.find((l) => l.code === code)?.native ?? code;
}

/** Parse a submitted service-languages value (registration) into the
 *  deduped list of valid platform codes, in the order given.
 *  Returns `{ codes, invalid }` — `invalid` holds every entry that is
 *  not one of the 7 platform codes, so the caller can REJECT the
 *  request instead of storing an unknown code (the column is a
 *  Postgres enum array — an unknown code would error the insert
 *  anyway). A missing or empty value is valid and means "not listed
 *  yet"; the owner can fill it later in the storefront edit. */
export function parseServiceLanguages(value: unknown): {
  codes: LanguageCode[];
  invalid: string[];
} {
  const raw: unknown[] = Array.isArray(value)
    ? value
    : typeof value === "string" && value.trim() !== ""
      ? value.split(",")
      : [];
  const codes: LanguageCode[] = [];
  const invalid: string[] = [];
  const seen = new Set<string>();
  for (const entry of raw) {
    const code = typeof entry === "string" ? entry.trim().toLowerCase() : "";
    if (code === "" || seen.has(code)) continue;
    seen.add(code);
    if (LANGUAGES.some((l) => l.code === code)) {
      codes.push(code as LanguageCode);
    } else {
      invalid.push(code);
    }
  }
  return { codes, invalid };
}
