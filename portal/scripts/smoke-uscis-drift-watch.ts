// Smoke — USCIS Fee & Edition Drift Watch (Dec 12, 2026, Expert
// Additions Bundle, Item 2).
//
// The watch REPORTS drift between the platform's stored USCIS facts
// (filing guides: fee note, edition date, official link, checked
// date) and the live official USCIS pages / G-1055 fee schedule. It
// never changes a fee, an edition, or a price. This smoke proves:
//   * the parsers extract edition dates and fee amounts from
//     representative USCIS page / schedule text (fixtures),
//   * the PDF text extractor reads a real FlateDecode content
//     stream,
//   * verdicts: match / fee drift / edition drift / missing stored
//     data -> unverified / fetch failure -> unverified,
//   * runDriftWatch end-to-end over fake fetchers,
//   * the SOURCE GUARD: neither the lib nor the cron route carries
//     any write path to formPages / uscisFilingGuides / stripePrices
//     (no imports of the price module, no mutation of stored data).

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";

import {
  DRIFT_WATCH_AUDIT_ENTITY_ID,
  G1055_PAGE_URL,
  driftWatchAuditDetail,
  extractDollarAmounts,
  extractEditionDate,
  extractPdfText,
  feeAmountsFromFeeNote,
  formatAmounts,
  htmlToText,
  judgeEdition,
  judgeFee,
  normalizeEditionDate,
  parseFeeScheduleSections,
  runDriftWatch,
  storedDriftInputs,
  summarizeDrift,
  type StoredDriftInput,
} from "../src/lib/uscisDriftWatch";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel: string) => readFileSync(join(root, rel), "utf8");
let passed = 0;
function check(name: string, fn: () => void | Promise<void>) {
  return Promise.resolve()
    .then(fn)
    .then(() => {
      passed += 1;
      console.log(`  ok ${passed}. ${name}`);
    });
}

console.log("smoke-uscis-drift-watch (Fee & Edition Drift Watch, Dec 12, 2026)");

async function main() {
  // ------------------------------------------------------------------
  // Stored truth shape
  // ------------------------------------------------------------------
  await check("stored inputs: one row per form page code (112), guide-backed fields", () => {
    const inputs = storedDriftInputs();
    assert.equal(inputs.length, 112);
    const n400 = inputs.find((i) => i.code === "N-400")!;
    assert.equal(n400.editionDate, "01/20/25");
    assert.equal(n400.officialUrl, "https://www.uscis.gov/n-400");
    assert.equal(n400.checkedDate, "2026-12-04");
    assert.ok(n400.uscisFee && n400.uscisFee.includes("$760"));
    const combo = inputs.find((i) => i.code === "I-130+NVC")!;
    assert.equal(combo.uscisFee, null);
    assert.equal(combo.editionDate, null);
  });

  // ------------------------------------------------------------------
  // Parsers
  // ------------------------------------------------------------------
  await check("htmlToText strips tags/scripts and decodes entities", () => {
    const text = htmlToText(
      `<html><head><script>var x = "Edition Date 01/01/99";</script></head>` +
        `<body><p>Filing&nbsp;Fee &amp; more</p></body></html>`,
    );
    assert.ok(text.includes("Filing Fee & more"));
    assert.ok(!text.includes("01/01/99"), "script content must not leak into text");
  });

  await check("extractEditionDate reads the USCIS Edition Date block", () => {
    // Mirrors the real page shape (accordion header + first date).
    const page = htmlToText(
      `<div>Edition Date</div><div><p>09/18/26<span>.</span> You can find the ` +
        `edition date at the bottom of the page on the form and instructions.</p></div>`,
    );
    assert.equal(extractEditionDate(page), "09/18/26");
    // Real-page trap (seen live on I-90 / I-601A / N-600): body prose
    // mentions the "Edition Date section" BEFORE the block itself —
    // the prose mention must not win, and must not yield a date.
    const proseFirst = htmlToText(
      `<p>You can find the current acceptable edition under the Edition Date section ` +
        `on each form's webpage.</p><div>Edition Date</div><p>01/20/25<span>.</span> ` +
        `You can find the edition date at the bottom of the page.</p>`,
    );
    assert.equal(extractEditionDate(proseFirst), "01/20/25");
    assert.equal(
      extractEditionDate("You can find the edition under the Edition Date section on each webpage."),
      null,
    );
    assert.equal(extractEditionDate("No dates here at all."), null);
    assert.equal(extractEditionDate("Edition Date — coming soon"), null);
    assert.equal(normalizeEditionDate("9/5/2026"), "09/05/26");
    assert.equal(normalizeEditionDate("not a date"), null);
  });

  await check("extractDollarAmounts dedupes, sorts, handles commas and $0", () => {
    assert.deepEqual(extractDollarAmounts("Pay $1,440 or $710, not $1,440 again; $0 too"), [
      0, 710, 1440,
    ]);
    assert.deepEqual(extractDollarAmounts("no money here"), []);
  });

  await check("feeAmountsFromFeeNote reads the real stored notes", () => {
    assert.deepEqual(
      feeAmountsFromFeeNote("$760 paper / $710 online / $380 reduced fee / $0 with an approved fee waiver."),
      [0, 380, 710, 760],
    );
    assert.deepEqual(
      feeAmountsFromFeeNote("$415–$465 depending on how you file — confirm the exact fee on the USCIS Fee Schedule."),
      [415, 465],
    );
    assert.deepEqual(feeAmountsFromFeeNote("$520 + $30 biometrics."), [30, 520]);
    assert.deepEqual(
      feeAmountsFromFeeNote("No USCIS filing fee for Form N-648 (a medical professional may charge for the exam)."),
      [0],
    );
    assert.equal(feeAmountsFromFeeNote(null), null);
  });

  await check("parseFeeScheduleSections splits the G-1055 text per form", () => {
    // Mirrors the extracted G-1055 PDF text shape: code on its own
    // line, title lines, (uscis.gov/<slug>) line, category rows.
    const schedule = [
      "N-400",
      "Application for",
      "Naturalization",
      "(",
      "uscis.gov/n-400",
      ")",
      "General filing, unless noted below.",
      "Paper Filing: $760",
      "Online Filing: $710",
      "If your income is low.",
      "Paper Filing: $380",
      "Certain applicants may be eligible for a Fee Waiver.",
      "$0",
      "N-426",
      "Request for Certification",
      "(",
      "uscis.gov/n-426",
      ")",
      "General filing",
      "$0",
      "Form G-1055 Edition 11/30/26",
    ].join("\n");
    const sections = parseFeeScheduleSections(schedule);
    assert.deepEqual(sections.get("N-400")!.amounts, [0, 380, 710, 760]);
    assert.deepEqual(sections.get("N-426")!.amounts, [0]);
    assert.equal(formatAmounts([710, 760]), "$710, $760");
  });

  await check("extractPdfText inflates a FlateDecode stream and reads Tj strings", () => {
    const content =
      "BT (N-400) Tj (General filing) Tj (Paper Filing: $760) Tj ET";
    const stream = deflateSync(Buffer.from(content, "latin1"));
    const pdf = Buffer.concat([
      Buffer.from("%PDF-1.4\n1 0 obj\n<< /Length 999 /Filter /FlateDecode >>\nstream\n", "latin1"),
      stream,
      Buffer.from("\nendstream\nendobj\n%%EOF", "latin1"),
    ]);
    const text = extractPdfText(new Uint8Array(pdf));
    assert.ok(text.includes("N-400"));
    assert.ok(text.includes("Paper Filing: $760"));
    assert.equal(extractPdfText(new Uint8Array(Buffer.from("not a pdf"))), "");
  });

  // ------------------------------------------------------------------
  // Verdicts
  // ------------------------------------------------------------------
  await check("judgeEdition: match, drift, missing stored -> unverified, fetch failure -> unverified", () => {
    const url = "https://www.uscis.gov/i-130";
    assert.equal(
      judgeEdition({ code: "I-130", stored: "04/01/24", live: "04/01/24", sourceUrl: url, fetchError: null }).verdict,
      "match",
    );
    const drift = judgeEdition({
      code: "I-130", stored: "04/01/24", live: "05/02/25", sourceUrl: url, fetchError: null,
    });
    assert.equal(drift.verdict, "drift");
    assert.equal(drift.stored, "04/01/24");
    assert.equal(drift.live, "05/02/25");
    assert.equal(
      judgeEdition({ code: "I-130", stored: null, live: "05/02/25", sourceUrl: url, fetchError: null }).verdict,
      "unverified",
    );
    const failed = judgeEdition({
      code: "I-130", stored: "04/01/24", live: null, sourceUrl: url, fetchError: "HTTP 403",
    });
    assert.equal(failed.verdict, "unverified");
    assert.ok(failed.note.includes("HTTP 403"));
  });

  await check("judgeFee: match, fee drift, no stored fee -> unverified, no schedule -> unverified", () => {
    const note = "$760 paper / $710 online / $380 reduced fee / $0 with an approved fee waiver.";
    assert.equal(
      judgeFee({ code: "N-400", storedFeeNote: note, liveAmounts: [0, 380, 710, 760], scheduleError: null }).verdict,
      "match",
    );
    const drift = judgeFee({
      code: "N-400", storedFeeNote: note, liveAmounts: [0, 380, 710, 780], scheduleError: null,
    });
    assert.equal(drift.verdict, "drift");
    assert.ok(drift.note.includes("$760"), "drift note names the missing stored amount");
    assert.equal(drift.sourceUrl, G1055_PAGE_URL);
    assert.equal(
      judgeFee({ code: "I-485", storedFeeNote: null, liveAmounts: [1440], scheduleError: null }).verdict,
      "unverified",
    );
    const noSchedule = judgeFee({
      code: "N-400", storedFeeNote: note, liveAmounts: null, scheduleError: "HTTP 503",
    });
    assert.equal(noSchedule.verdict, "unverified");
    assert.ok(noSchedule.note.includes("HTTP 503"));
  });

  // ------------------------------------------------------------------
  // End-to-end over fake fetchers
  // ------------------------------------------------------------------
  await check("runDriftWatch: fake fetchers -> per-field entries + summary + audit detail", async () => {
    const inputs: StoredDriftInput[] = [
      {
        code: "N-400",
        uscisFee: "$760 paper / $710 online.",
        editionDate: "01/20/25",
        officialUrl: "https://www.uscis.gov/n-400",
        checkedDate: "2026-12-04",
      },
      {
        code: "I-999",
        uscisFee: "$100.",
        editionDate: "01/01/24",
        officialUrl: "https://www.uscis.gov/i-999",
        checkedDate: null,
      },
    ];
    // A minimal real PDF whose content stream carries a fee schedule.
    const scheduleContent =
      "BT (N-400) Tj (General filing) Tj (Paper Filing: $760) Tj (Online Filing: $710) Tj ET";
    const stream = deflateSync(Buffer.from(scheduleContent, "latin1"));
    const pdf = new Uint8Array(
      Buffer.concat([
        Buffer.from("%PDF-1.4\n1 0 obj\n<< /Filter /FlateDecode >>\nstream\n", "latin1"),
        stream,
        Buffer.from("\nendstream\nendobj\n%%EOF", "latin1"),
      ]),
    );
    const entries = await runDriftWatch(inputs, {
      fetchBytes: async () => pdf,
      fetchText: async (url: string) => {
        if (url.endsWith("/n-400")) {
          return "<div>Edition Date</div><p>01/20/25. You can find the edition date at the bottom.</p>";
        }
        throw new Error("HTTP 404");
      },
    });
    assert.equal(entries.length, 4);
    const byKey = new Map(entries.map((e) => [`${e.code}:${e.field}`, e]));
    assert.equal(byKey.get("N-400:fee")!.verdict, "match");
    assert.equal(byKey.get("N-400:edition")!.verdict, "match");
    assert.equal(byKey.get("I-999:fee")!.verdict, "unverified"); // no G-1055 section
    assert.equal(byKey.get("I-999:edition")!.verdict, "unverified"); // fetch failed
    const summary = summarizeDrift(entries, "2026-12-12T15:00:00.000Z");
    assert.equal(summary.totalForms, 2);
    assert.equal(summary.match, 2);
    assert.equal(summary.unverified, 2);
    assert.equal(summary.drift, 0);
    const detail = driftWatchAuditDetail(summary);
    assert.equal(detail.match_count, 2);
    assert.equal(detail.drifted_codes, null);
    assert.ok(DRIFT_WATCH_AUDIT_ENTITY_ID.includes("d121"));
    // The audit detail carries counts + codes only — no amounts, ever.
    assert.ok(!JSON.stringify(detail).includes("$"));
  });

  // ------------------------------------------------------------------
  // Source guard: REPORT-ONLY. No write path to the stored truth.
  // ------------------------------------------------------------------
  await check("source guard: lib + cron route cannot write fees, editions, or prices", () => {
    const lib = read("src/lib/uscisDriftWatch.ts");
    const route = read("src/app/api/cron/uscis-drift-watch/route.ts");
    for (const [label, src] of [["lib", lib], ["route", route]] as const) {
      assert.ok(!/from\s+["'][^"']*stripePrices/.test(src), `${label} must not import stripePrices`);
      assert.ok(!/\.insert\(|\.update\(|\.upsert\(|\.delete\(/.test(src.replace(/writeAuditLog/g, "")),
        `${label} must not write to any table (the audit-log summary line is the only write, via writeAuditLog)`);
      assert.ok(!/LOCKED_PRICE|BUNDLE_PRICES|offered\s*:/.test(src), `${label} must not touch price/bundle data`);
    }
    // The lib READS the stored truth (formPages + uscisFilingGuides)
    // and nothing else from the catalog modules.
    assert.ok(lib.includes('from "./formPages"'));
    assert.ok(lib.includes('from "./uscisFilingGuides"'));
    // The route's only lib writes are the audit summary.
    assert.ok(route.includes("writeAuditLog"));
    assert.ok(route.includes("uscis_drift_watch_run"));
    assert.ok(route.includes("checkCronAuth"), "cron route keeps the fail-closed cron auth");
    // vercel.json carries the weekly cron entry.
    const vercel = JSON.parse(read("vercel.json")) as {
      crons: { path: string; schedule: string }[];
    };
    const entry = vercel.crons.find((c) => c.path === "/api/cron/uscis-drift-watch");
    assert.ok(entry, "weekly cron entry exists in vercel.json");
    assert.equal(entry!.schedule, "0 13 * * 1");
  });

  console.log(`\nsmoke-uscis-drift-watch: ${passed} checks passed`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
