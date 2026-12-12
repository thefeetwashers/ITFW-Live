// Photo Coach (Dec 12, 2026 — Expert Additions Round 2, item 2).
//
// The browser half of src/lib/photoCoach.ts: when the client picks
// a JPEG/PNG, the image is drawn to a small canvas ON THIS DEVICE
// and the pixels are read back locally. Nothing is uploaded, sent,
// or fetched for the check — the file only travels when the client
// presses Upload (or "Send it anyway"). If the photo cannot be
// decoded here, the coach stays silent (state "unchecked"): it
// never blocks an upload and never claims a verdict it did not
// measure.
//
// Renders: a live hint line once the check finishes ("looks
// readable" in green, or the problem in amber), and — when the
// parent opens the nudge because the client pressed Upload with a
// flagged photo — the nudge panel with RETAKE and SEND IT ANYWAY.
// Both paths always exist: the coach advises, the client decides,
// and the human review remains the judge.
"use client";

import { useEffect, useRef, useState } from "react";
import {
  analyzePhotoPixels,
  isCoachableImage,
  photoCoachCopy,
  type PhotoAnalysis,
} from "@/lib/photoCoach";

type CoachState =
  | { kind: "idle" }
  | { kind: "checking" }
  | { kind: "done"; analysis: PhotoAnalysis }
  | { kind: "unchecked" };

async function analyseFile(file: File): Promise<PhotoAnalysis | null> {
  try {
    if (typeof createImageBitmap !== "function") return null;
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 256 / Math.max(bitmap.width, 1));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0, width, height);
    const imageData = ctx.getImageData(0, 0, width, height);
    return analyzePhotoPixels(imageData.data, width, height);
  } catch {
    return null;
  }
}

export default function PhotoCoach({
  file,
  language,
  nudgeOpen,
  onResult,
  onRetake,
  onSendAnyway,
}: {
  file: File | null;
  language: string;
  nudgeOpen: boolean;
  onResult: (analysis: PhotoAnalysis | null) => void;
  onRetake: () => void;
  onSendAnyway: () => void;
}) {
  const [state, setState] = useState<CoachState>({ kind: "idle" });
  const runRef = useRef(0);
  const copy = photoCoachCopy(language);

  useEffect(() => {
    runRef.current += 1;
    const run = runRef.current;
    if (!file || !isCoachableImage(file)) {
      setState({ kind: "idle" });
      onResult(null);
      return;
    }
    setState({ kind: "checking" });
    void (async () => {
      const analysis = await analyseFile(file);
      if (runRef.current !== run) return;
      if (!analysis) {
        setState({ kind: "unchecked" });
        onResult(null);
        return;
      }
      setState({ kind: "done", analysis });
      onResult(analysis);
    })();
    // onResult is the parent's stable setState wrapper.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file]);

  if (!file || !isCoachableImage(file)) return null;

  return (
    <div className="mt-2">
      {state.kind === "checking" ? (
        <p className="text-sm text-slate-500">{copy.checking}</p>
      ) : null}
      {state.kind === "done" && state.analysis.readable ? (
        <p className="text-sm font-medium text-green-800">
          ✓ {copy.readable}{" "}
          <span className="font-normal text-slate-500">{copy.honesty}</span>
        </p>
      ) : null}
      {state.kind === "done" && !state.analysis.readable ? (
        <p className="text-sm font-medium text-amber-800">
          {state.analysis.issues.map((i) => copy.issueLine[i]).join(" ")}{" "}
          <span className="font-normal text-slate-500">{copy.honesty}</span>
        </p>
      ) : null}

      {nudgeOpen && state.kind === "done" && !state.analysis.readable ? (
        <div
          role="alert"
          className="mt-2 rounded border border-amber-400 bg-amber-50 px-3 py-3 text-sm text-amber-900"
        >
          <p className="font-semibold">
            {state.analysis.issues.map((i) => copy.issueLine[i]).join(" ")}
          </p>
          <p className="mt-1">{copy.followUp}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onRetake}
              className="rounded bg-slate-900 px-3 py-2 text-sm font-semibold text-white"
            >
              {copy.retake}
            </button>
            <button
              type="button"
              onClick={onSendAnyway}
              className="rounded border border-amber-600 bg-white px-3 py-2 text-sm font-semibold text-amber-900"
            >
              {copy.sendAnyway}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
