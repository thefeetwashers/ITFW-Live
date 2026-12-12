#!/usr/bin/env python3
"""Text-extraction proof helper for scripts/smoke-packet-assembly.ts.

Reads a JSON manifest of checks:
  {"checks": [{"pdf": path, "page": 4 | null, "contains": "SANTOS"}, ...]}
and prints a JSON list of {"ok": bool, "detail": str} in the same order.
"page" is 1-based; null means search every page's text.

This is the read-back half of the packet-assembly proof: the values a
filled packet CLAIMS to contain must be visible in the produced PDF's
own text layer — not just in the fill code's return value.

Requires: pypdf  (pip install pypdf)
"""
import json
import sys


def main() -> int:
    try:
        import pypdf
    except ImportError:
        print(json.dumps([{"ok": False, "detail": "pypdf not installed"}]))
        return 0
    manifest = json.load(open(sys.argv[1]))
    results = []
    cache = {}
    for check in manifest["checks"]:
        path = check["pdf"]
        try:
            if path not in cache:
                reader = pypdf.PdfReader(path)
                if reader.is_encrypted:
                    reader.decrypt("")
                cache[path] = [(p.extract_text() or "") for p in reader.pages]
            pages = cache[path]
            if check.get("page"):
                text = pages[check["page"] - 1] if check["page"] <= len(pages) else ""
            else:
                text = "\n".join(pages)
            ok = check["contains"] in text
            results.append(
                {
                    "ok": ok,
                    "detail": (
                        f"found {check['contains']!r} in {path} page {check.get('page')}"
                        if ok
                        else f"MISSING {check['contains']!r} in {path} page {check.get('page')}"
                    ),
                }
            )
        except Exception as exc:  # noqa: BLE001 — report, never crash the smoke
            results.append({"ok": False, "detail": f"error reading {path}: {exc}"})
    print(json.dumps(results))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
