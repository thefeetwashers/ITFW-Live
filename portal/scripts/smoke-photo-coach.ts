// Smoke test: PHOTO COACH (Dec 12, 2026 — Expert Additions Round 2,
// item 2). Run with:
//   npx -y tsx scripts/smoke-photo-coach.ts
//
// NO BROWSER, NO NETWORK, NO REAL FILES. The pixel math is proven
// on synthetic RGBA arrays built in this script; the component and
// the wiring are proven from source. Proves:
//   1. A sharp, normally lit "document" (white page, dark text
//      bars) reads READABLE — no issues.
//   2. A uniform frame (no edges at all) is flagged BLURRY — a
//      photo with no readable detail left.
//   3. A near-black frame is flagged DARK (and blurry).
//   4. A fully clipped white frame is flagged GLARE.
//   5. A soft-focus text page (blurred bars) is flagged BLURRY
//      while the same page sharp is not — the check reacts to
//      focus, not to content.
//   6. A degenerate input invents no problem (readable, zeroed).
//   7. Copy exists in EN/ES/HT for every string; the EN nudge names
//      USCIS and always offers both RETAKE and SEND ANYWAY; the
//      honesty line (readability, not correctness) is present.
//   8. Wiring, from source: the coach lib performs NO network call
//      (no fetch, no upload endpoint); the component decodes via
//      canvas/createImageBitmap only; CaseUploads mounts the coach
//      behind its photoCoach prop and intercepts Upload through
//      the nudge (upload(true) is the only bypass); the workspace
//      passes photoCoach={isClient} — professional viewers are
//      never coached; PDFs are not coachable.
//
// This script is excluded from tsc (see tsconfig.json "exclude").
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  analyzePhotoPixels,
  isCoachableImage,
  photoCoachCopy,
  BLUR_EDGE_ENERGY_MAX,
  DARK_LUMINANCE_MAX,
  GLARE_CLIPPED_FRACTION_MIN,
} from "../src/lib/photoCoach";

function file(rel: string): string {
  return readFileSync(`${__dirname}/${rel}`, "utf8");
}

let passed = 0;
function check(name: string, cond: boolean) {
  assert.ok(cond, name);
  passed += 1;
  console.log(`PASS ${name}`);
}

function frame(
  width: number,
  height: number,
  paint: (x: number, y: number) => [number, number, number]
): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b] = paint(x, y);
      const i = (y * width + x) * 4;
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = 255;
    }
  }
  return data;
}

/** A "document": bright page (luma ~235, below the clip point)
 *  with dark text bars every few rows. */
function documentFrame(): Uint8ClampedArray {
  const W = 120;
  const H = 90;
  return frame(W, H, (x, y) => {
    const inBar = y % 9 < 3 && x > 8 && x < W - 8;
    return inBar ? [25, 25, 25] : [235, 235, 232];
  });
}

/** A real box blur over the RGBA frame — what defocus does to edge
 *  energy. The blurred fixture is the sharp document AFTER this
 *  pass, so the smoke tests the metric against actual blur, not
 *  against a hand-drawn idea of it. */
function boxBlur(
  src: Uint8ClampedArray,
  width: number,
  height: number,
  radius: number
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(src.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let r = 0,
        g = 0,
        b = 0,
        n = 0;
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          const sx = Math.min(width - 1, Math.max(0, x + dx));
          const sy = Math.min(height - 1, Math.max(0, y + dy));
          const i = (sy * width + sx) * 4;
          r += src[i];
          g += src[i + 1];
          b += src[i + 2];
          n += 1;
        }
      }
      const o = (y * width + x) * 4;
      out[o] = r / n;
      out[o + 1] = g / n;
      out[o + 2] = b / n;
      out[o + 3] = 255;
    }
  }
  return out;
}

function main() {
  // --- 1. Sharp document: readable ---------------------------------
  {
    const a = analyzePhotoPixels(documentFrame(), 120, 90);
    check("sharp document is readable", a.readable && a.issues.length === 0);
    check(
      "sharp document edge energy is well above the blur line",
      a.edgeEnergy > BLUR_EDGE_ENERGY_MAX * 2
    );
    check(
      "sharp document is neither dark nor clipped",
      a.brightness > DARK_LUMINANCE_MAX &&
        a.clippedFraction <= GLARE_CLIPPED_FRACTION_MIN
    );
  }

  // --- 2. Uniform frame: blurry -------------------------------------
  {
    const data = frame(64, 64, () => [140, 140, 140]);
    const a = analyzePhotoPixels(data, 64, 64);
    check("uniform frame is flagged blurry", a.issues.includes("blurry"));
    check("uniform frame is not dark or glare", !a.issues.includes("dark") && !a.issues.includes("glare"));
    check("uniform frame edge energy is zero", a.edgeEnergy === 0);
  }

  // --- 3. Near-black frame: dark ------------------------------------
  {
    const data = frame(64, 64, () => [18, 18, 18]);
    const a = analyzePhotoPixels(data, 64, 64);
    check("near-black frame is flagged dark", a.issues.includes("dark"));
    check("near-black brightness is measured", a.brightness < DARK_LUMINANCE_MAX);
  }

  // --- 4. Clipped white frame: glare --------------------------------
  {
    const data = frame(64, 64, () => [255, 255, 255]);
    const a = analyzePhotoPixels(data, 64, 64);
    check("clipped frame is flagged glare", a.issues.includes("glare"));
    check("clipped fraction is 1", a.clippedFraction === 1);
  }

  // --- 5. Blurred document: blurry, sharp twin is not ----------------
  {
    const blurred = boxBlur(documentFrame(), 120, 90, 3);
    const a = analyzePhotoPixels(blurred, 120, 90);
    check("blurred document is flagged blurry", a.issues.includes("blurry"));
    check("blurred document is not flagged readable", !a.readable);
    const sharp = analyzePhotoPixels(documentFrame(), 120, 90);
    check(
      "blur cut the edge energy by more than half",
      a.edgeEnergy < sharp.edgeEnergy / 2
    );
  }

  // --- 6. Degenerate input -------------------------------------------
  {
    const a = analyzePhotoPixels(new Uint8ClampedArray(0), 0, 0);
    check("empty input invents no problem", a.readable && a.issues.length === 0);
  }

  // --- 7. Copy --------------------------------------------------------
  for (const lang of ["en", "es", "ht"] as const) {
    const copy = photoCoachCopy(lang);
    check(
      `${lang} copy is complete`,
      copy.checking.length > 0 &&
        copy.readable.length > 0 &&
        copy.issueLine.blurry.length > 0 &&
        copy.issueLine.glare.length > 0 &&
        copy.issueLine.dark.length > 0 &&
        copy.followUp.length > 0 &&
        copy.honesty.length > 0 &&
        copy.retake.length > 0 &&
        copy.sendAnyway.length > 0
    );
  }
  {
    const en = photoCoachCopy("en");
    check("EN blur line names USCIS", en.issueLine.blurry.includes("USCIS"));
    check(
      "EN follow-up promises the human review",
      en.followUp.includes("reviews every document")
    );
    check("unknown language falls back to English", photoCoachCopy("fr") === en);
    check("JPEG is coachable", isCoachableImage({ type: "image/jpeg" }));
    check("PNG is coachable", isCoachableImage({ type: "image/png" }));
    check("PDF is not coachable", !isCoachableImage({ type: "application/pdf" }));
  }

  // --- 8. Wiring, from source ----------------------------------------
  {
    const lib = file("../src/lib/photoCoach.ts");
    check(
      "coach lib makes no network call",
      !lib.includes("fetch(") && !lib.includes("/api/documents/upload")
    );
    const component = file("../src/components/case-workspace/PhotoCoach.tsx");
    check(
      "component decodes locally (canvas + createImageBitmap)",
      component.includes("createImageBitmap") &&
        component.includes("getImageData") &&
        !component.includes("fetch(")
    );
    check(
      "component offers both retake and send-anyway",
      component.includes("onRetake") && component.includes("onSendAnyway")
    );
    const uploads = file("../src/components/case-workspace/CaseUploads.tsx");
    check(
      "CaseUploads mounts the coach behind the prop",
      uploads.includes("photoCoach") && uploads.includes("<PhotoCoach")
    );
    check(
      "CaseUploads intercepts upload through the nudge",
      uploads.includes("setNudgeOpen(true)") && uploads.includes("upload(true)")
    );
    const workspace = file("../src/app/portal/case/[caseId]/workspace/page.tsx");
    check(
      "workspace passes the coach to the client viewer only",
      workspace.includes("photoCoach={isClient}")
    );
  }

  console.log(`\n${passed} assertions passed — photo coach.`);
}

main();
