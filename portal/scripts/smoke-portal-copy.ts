// Smoke — portal i18n framework (Dec 12, 2026, Final Sweep B
// item 2). Proves: the parse fails safe to English; every
// language carries the same copy structure (no missing keys —
// a missing key would render "undefined" on a client's
// portal); the ES/HT strings are FLAGGED as drafts in code
// (never silently presented as checked copy); the document
// state labels map correctly; and the four wired surfaces
// actually read the module (portal home header, case
// workspace, Document Vault, bundle checklist states) with
// the review note rendered in ES/HT mode.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  PORTAL_COPY,
  PORTAL_COPY_REVIEW_NOTE,
  PORTAL_COPY_STATUS,
  docStatusLabel,
  parsePortalLang,
  type PortalLang,
} from "../src/lib/portalCopy";

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean, detail = "") {
  if (cond) {
    pass += 1;
    console.log(`  PASS ${name}`);
  } else {
    fail += 1;
    console.log(`  FAIL ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

const root = process.cwd();
const read = (rel: string) => readFileSync(join(root, rel), "utf8");

console.log("portal copy framework — parse + structure");
check("es parses to es", parsePortalLang("es") === "es");
check("ht parses to ht", parsePortalLang("ht") === "ht");
check("en parses to en", parsePortalLang("en") === "en");
check("fr falls back to en (no checked copy yet)", parsePortalLang("fr") === "en");
check("null falls back to en", parsePortalLang(null) === "en");
check("junk falls back to en", parsePortalLang("xx") === "en");
check("undefined falls back to en", parsePortalLang(undefined) === "en");

function keyShape(value: unknown, prefix = ""): string[] {
  if (typeof value !== "object" || value === null) return [prefix];
  return Object.entries(value as Record<string, unknown>).flatMap(([k, v]) =>
    keyShape(v, prefix ? `${prefix}.${k}` : k)
  );
}
const enShape = keyShape(PORTAL_COPY.en).sort();
for (const lang of ["es", "ht"] as const) {
  const shape = keyShape(PORTAL_COPY[lang]).sort();
  check(
    `${lang} copy has the identical key structure to en`,
    JSON.stringify(shape) === JSON.stringify(enShape),
    `missing/extra: ${enShape.filter((k) => !shape.includes(k)).join(",")}`
  );
  check(
    `${lang} copy has no empty strings`,
    keyShape(PORTAL_COPY[lang]).every((k) => {
      const v = k.split(".").reduce<unknown>((acc, part) => (acc as Record<string, unknown>)?.[part], PORTAL_COPY[lang]);
      return typeof v === "string" && v.trim().length > 0;
    })
  );
}

console.log("portal copy framework — draft honesty");
check(
  "es is flagged draft-pending-native-review in code",
  PORTAL_COPY_STATUS.es === "draft-pending-native-review"
);
check(
  "ht is flagged draft-pending-native-review in code",
  PORTAL_COPY_STATUS.ht === "draft-pending-native-review"
);
check("en is the reference", PORTAL_COPY_STATUS.en === "reference");
check(
  "review note exists for es and ht, empty for en",
  PORTAL_COPY_REVIEW_NOTE.es.length > 10 &&
    PORTAL_COPY_REVIEW_NOTE.ht.length > 10 &&
    PORTAL_COPY_REVIEW_NOTE.en === ""
);
const moduleSrc = read("src/lib/portalCopy.ts");
check(
  "module header states the draft status + the one-switch rule",
  moduleSrc.includes("DRAFTS pending native-speaker review") &&
    moduleSrc.includes("SAME single")
);
check(
  "Document Vault renderings reused from checked copy",
  PORTAL_COPY.es.uploads.heading.includes("Baúl de Documentos") &&
    PORTAL_COPY.ht.uploads.heading.includes("Vout Dokiman")
);

console.log("portal copy framework — labels + English reference");
check(
  "docStatusLabel maps all four states",
  docStatusLabel(PORTAL_COPY.en, "accepted") === "Accepted" &&
    docStatusLabel(PORTAL_COPY.en, "under_review") === "Under review" &&
    docStatusLabel(PORTAL_COPY.en, "retake_requested") === "Retake requested" &&
    docStatusLabel(PORTAL_COPY.en, "anything_else") ===
      "Uploaded — waiting for review"
);
check(
  "English reference strings are the portal's existing words",
  PORTAL_COPY.en.home.atAGlance === "Your case, at a glance" &&
    PORTAL_COPY.en.workspace.title === "Case workspace" &&
    PORTAL_COPY.en.uploads.heading === "Client uploads — Document Vault" &&
    PORTAL_COPY.en.checklist.complete === "Complete" &&
    PORTAL_COPY.en.checklist.inProgress === "In progress" &&
    PORTAL_COPY.en.checklist.missing === "Missing"
);
check(
  "casesNote carries the {count}/{forms} placeholders",
  PORTAL_COPY.en.home.casesNote.includes("{count}") &&
    PORTAL_COPY.en.home.casesNote.includes("{forms}")
);

console.log("portal copy framework — wiring guards");
const header = read("src/components/portal/PortalHomeHeader.tsx");
check(
  "PortalHomeHeader reads portalCopy + shows the review note",
  header.includes("PORTAL_COPY") &&
    header.includes("parsePortalLang(preferredLanguage)") &&
    header.includes("PORTAL_COPY_REVIEW_NOTE") &&
    header.includes("copy.home.atAGlance") &&
    !header.includes("Your case, at a glance")
);
const workspace = read("src/app/portal/case/[caseId]/workspace/page.tsx");
check(
  "workspace chrome reads portalCopy from its /api/me language",
  workspace.includes("parsePortalLang(me?.preferredLanguage)") &&
    workspace.includes("copy.workspace.title") &&
    workspace.includes("copy.docStates") &&
    workspace.includes("PORTAL_COPY_REVIEW_NOTE")
);
const uploads = read("src/components/case-workspace/CaseUploads.tsx");
check(
  "CaseUploads reads the hook + shared docStatusLabel",
  uploads.includes("usePortalLang") &&
    uploads.includes("docStatusLabel") &&
    uploads.includes("copy.uploads.heading") &&
    !uploads.includes("Client uploads — Document Vault")
);
const bundleCheck = read("src/components/portal/BundleCompletionCheck.tsx");
check(
  "BundleCompletionCheck states read the checklist copy",
  bundleCheck.includes("checklistCopy.complete") &&
    bundleCheck.includes("checklistCopy.inProgress") &&
    bundleCheck.includes("checklistCopy.missing")
);
const hook = read("src/components/portal/usePortalLang.ts");
check(
  "usePortalLang reads /api/me preferredLanguage through the parse",
  hook.includes("/api/me") &&
    hook.includes("preferredLanguage") &&
    hook.includes("parsePortalLang")
);

const langs: PortalLang[] = ["en", "es", "ht"];
check("all three languages exported", langs.every((l) => PORTAL_COPY[l] !== undefined));

console.log(`\nsmoke-portal-copy: ${pass} passed, ${fail} failed`);
process.exit(fail > 0 ? 1 : 0);
