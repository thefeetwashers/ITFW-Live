// Photo Coach — an in-browser readability check for client photo
// uploads (Dec 12, 2026 — Expert Additions Round 2, item 2).
//
// WHAT IT IS: when a client picks a photo of a document, this lib's
// pixel math runs ON THE CLIENT'S DEVICE (the component draws the
// image to a small canvas and reads the pixels back locally). The
// image never leaves the device for this check — no upload, no
// external service, no API call. The check looks for three plain
// problems: the photo is blurry, it has blown-out glare, or it is
// too dark. The client gets an immediate nudge in their language
// and can always RETAKE or SEND IT ANYWAY — the coach is a nudge,
// never a block. The human review stays the judge: the coach checks
// READABILITY ONLY, never whether the document is the right one,
// and its copy says exactly that.
//
// WHAT IT IS NOT: not an OCR, not a document verifier, not a USCIS
// acceptance test. Thresholds are conservative heuristics (below) —
// they speak only when a problem is clear, and the copy always says
// "may not be able to read it", never "will be rejected".
//
// Pure functions only in this file (pixel arrays in, verdict out) so
// the smoke can prove the behaviour without a browser. The canvas
// work lives in src/components/case-workspace/PhotoCoach.tsx.
//
// ES/HT copy: plain UI strings drafted under the codebase's
// translation precedent (the same footing as lib/unsubscribeCopy.ts)
// — pending native-speaker review, like that copy.

export type PhotoIssue = "blurry" | "glare" | "dark";

export interface PhotoAnalysis {
  /** Problems found, in display order (blur, glare, dark). Empty
   *  when the photo looks readable. */
  issues: PhotoIssue[];
  readable: boolean;
  /** Mean luminance, 0–255. */
  brightness: number;
  /** Mean neighbour-difference (edge energy) on the sample grid. */
  edgeEnergy: number;
  /** Fraction of pixels clipped at near-pure white (luma >= 253). */
  clippedFraction: number;
}

/** Below this mean luminance a photo of a document is too dark to
 *  read comfortably. Conservative: ordinary indoor photos of paper
 *  sit far above it. */
export const DARK_LUMINANCE_MAX = 55;
/** Above this share of fully clipped pixels, a bright patch is
 *  likely glare washing the page out. A normally lit white page
 *  sits below the clip point; only overexposure/glare pushes a
 *  third of the frame to pure white. */
export const GLARE_CLIPPED_FRACTION_MIN = 0.3;
/** Below this edge energy the sample has almost no readable detail
 *  left — text edges are gone. A sharp photo of a document scores
 *  many times this. */
export const BLUR_EDGE_ENERGY_MAX = 7;

function luma(r: number, g: number, b: number): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Analyse an RGBA pixel array (e.g. from a downscaled canvas).
 *  Deterministic, no I/O. A degenerate input (no pixels) returns a
 *  readable verdict with zeroed measures — the coach never invents
 *  a problem it could not measure. */
export function analyzePhotoPixels(
  data: Uint8ClampedArray,
  width: number,
  height: number
): PhotoAnalysis {
  const pixelCount = width * height;
  if (pixelCount <= 0 || data.length < pixelCount * 4) {
    return {
      issues: [],
      readable: true,
      brightness: 0,
      edgeEnergy: 0,
      clippedFraction: 0,
    };
  }
  const gray = new Float32Array(pixelCount);
  let sum = 0;
  let clipped = 0;
  for (let i = 0; i < pixelCount; i++) {
    const v = luma(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
    gray[i] = v;
    sum += v;
    if (v >= 253) clipped += 1;
  }
  const brightness = sum / pixelCount;
  const clippedFraction = clipped / pixelCount;

  let edgeSum = 0;
  let edgeCount = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      if (x + 1 < width) {
        edgeSum += Math.abs(gray[idx + 1] - gray[idx]);
        edgeCount += 1;
      }
      if (y + 1 < height) {
        edgeSum += Math.abs(gray[idx + width] - gray[idx]);
        edgeCount += 1;
      }
    }
  }
  const edgeEnergy = edgeCount > 0 ? edgeSum / edgeCount : 0;

  const issues: PhotoIssue[] = [];
  if (edgeEnergy < BLUR_EDGE_ENERGY_MAX) issues.push("blurry");
  if (clippedFraction > GLARE_CLIPPED_FRACTION_MIN) issues.push("glare");
  if (brightness < DARK_LUMINANCE_MAX) issues.push("dark");
  return {
    issues,
    readable: issues.length === 0,
    brightness,
    edgeEnergy,
    clippedFraction,
  };
}

// ---------------------------------------------------------------------------
// Copy — EN / ES / HT (the portal's three languages, narrowed by
// autopilotLanguage in src/lib/missingDocAutopilot.ts).
// ---------------------------------------------------------------------------

export type PhotoCoachLanguage = "en" | "es" | "ht";

export interface PhotoCoachCopy {
  checking: string;
  readable: string;
  issueLine: Record<PhotoIssue, string>;
  followUp: string;
  honesty: string;
  retake: string;
  sendAnyway: string;
}

const COPY: Record<PhotoCoachLanguage, PhotoCoachCopy> = {
  en: {
    checking: "Checking the photo…",
    readable: "This photo looks readable.",
    issueLine: {
      blurry: "This photo looks blurry — USCIS may not be able to read it.",
      glare:
        "This photo has bright glare on it — USCIS may not be able to read it.",
      dark: "This photo looks too dark — USCIS may not be able to read it.",
    },
    followUp:
      "You can retake it now, or send it anyway — a person on our team reviews every document and will tell you if it cannot be used.",
    honesty:
      "This check only looks at whether the photo can be read. It does not check whether the document is the right one.",
    retake: "Retake photo",
    sendAnyway: "Send it anyway",
  },
  es: {
    checking: "Revisando la foto…",
    readable: "Esta foto se ve legible.",
    issueLine: {
      blurry: "Esta foto se ve borrosa — es posible que USCIS no pueda leerla.",
      glare:
        "Esta foto tiene un brillo fuerte — es posible que USCIS no pueda leerla.",
      dark: "Esta foto se ve muy oscura — es posible que USCIS no pueda leerla.",
    },
    followUp:
      "Puede tomarla otra vez ahora, o enviarla de todos modos — una persona de nuestro equipo revisa cada documento y le dirá si no se puede usar.",
    honesty:
      "Esta revisión solo mira si la foto se puede leer. No revisa si el documento es el correcto.",
    retake: "Tomar la foto otra vez",
    sendAnyway: "Enviarla de todos modos",
  },
  ht: {
    checking: "N ap tcheke foto a…",
    readable: "Foto sa a parèt lizib.",
    issueLine: {
      blurry: "Foto sa a parèt flou — USCIS ka pa kapab li l.",
      glare: "Foto sa a gen yon ekla fò sou li — USCIS ka pa kapab li l.",
      dark: "Foto sa a parèt twò fonse — USCIS ka pa kapab li l.",
    },
    followUp:
      "Ou ka refè l kounye a, oswa voye l kanmenm — yon moun nan ekip nou an revize chak dokiman epi l ap di w si yo pa ka sèvi avè l.",
    honesty:
      "Tchek sa a sèlman gade si yo ka li foto a. Li pa tcheke si dokiman an se bon dokiman an.",
    retake: "Refè foto a",
    sendAnyway: "Voye l kanmenm",
  },
};

export function photoCoachCopy(language: string): PhotoCoachCopy {
  if (language === "es" || language === "ht") return COPY[language];
  return COPY.en;
}

/** True for the image types the vault accepts and the coach can
 *  read (JPEG / PNG). PDFs are never coached — the coach reads
 *  pixels, and it says nothing about a file it cannot see. */
export function isCoachableImage(file: { type: string }): boolean {
  return file.type === "image/jpeg" || file.type === "image/png";
}
