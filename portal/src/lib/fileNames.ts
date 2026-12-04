// Uploaded-file name sanitising — shared by the upload routes.
//
// Moved here Dec 3, 2026 (tsc fix): exported helpers in a route file
// break Next's generated route-type constraint (the .next/types
// check for app/api/**/route.ts), so no route file may export a
// helper. The bodies are verbatim the ones that lived in
// src/app/api/letter-reader/route.ts (sanitizeLetterFileName) and
// src/app/api/documents/upload/route.ts (sanitizeFileName) — same
// behaviour, only the location changed.
//
// Rule: strip path characters and cap the length. The result is a
// filename only, never a path.
export function sanitizeLetterFileName(name: string): string {
  const base = name
    .split(/[\\/]/)
    .pop()
    ?.replace(/[^a-zA-Z0-9._-]+/g, "_")
    .replace(/^\.+/, "")
    .slice(0, 120);
  return base && base.length > 0 ? base : "letter";
}

/** Strip path characters and cap the length. The result is a
 *  filename only, never a path. */
export function sanitizeFileName(name: string): string {
  const base = name
    .split(/[\\/]/)
    .pop()
    ?.replace(/[^a-zA-Z0-9._-]+/g, "_")
    .replace(/^\.+/, "")
    .slice(0, 120);
  return base && base.length > 0 ? base : "document";
}
