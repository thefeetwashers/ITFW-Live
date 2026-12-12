#!/usr/bin/env python3
"""Ingest an official USCIS form PDF into a packet-assembly template.

Why this exists (verified Dec 12, 2026): every current USCIS fillable
PDF is AES-encrypted with an EMPTY user password and carries an XFA
hybrid layer. pdf-lib — the portal's PDF engine — FAILS to load the
originals. pypdf opens them with the empty password and writes a
decrypted copy that pdf-lib loads cleanly. The vault therefore stores
the DECRYPTED/NORMALIZED copy produced here, never the raw download.

Procedure (per form):
  1. python3 scripts/ingest-uscis-template.py I-539
     - downloads the official PDF from the uscis.gov URL recorded in
       src/lib/packetTemplates.ts (FORMS below mirrors that registry),
     - checks the MD5 of the download against the registry — a mismatch
       means USCIS issued a new edition and the AcroForm mapping in
       src/lib/packetAssembly.ts MUST be re-verified before use,
     - checks the footer edition string against the registry,
     - writes the normalized copy to the --out path.
  2. Upload the normalized copy to the private Supabase `vault` bucket
     at templates/<FORM>/<edition-file>.pdf (see packetTemplates.ts).
     The PDFs are NEVER committed to this repo or the public bundle.

Requires: pypdf + cryptography  (pip install pypdf cryptography)
"""
import hashlib
import pathlib
import sys
import urllib.request

FORMS = {
    "I-131": {
        "url": "https://www.uscis.gov/sites/default/files/document/forms/i-131.pdf",
        "edition": "04/22/26",
        "edition_file": "04-22-26",
        "md5": "89ae43cca16be6cf408c0c1a5518b25e",
        "fields": 341,
    },
    "I-751": {
        "url": "https://www.uscis.gov/sites/default/files/document/forms/i-751.pdf",
        "edition": "04/01/24",
        "edition_file": "04-01-24",
        "md5": "07d1f33095e5b08d8ae915c8a71607d0",
        "fields": 329,
    },
    "I-539": {
        "url": "https://www.uscis.gov/sites/default/files/document/forms/i-539.pdf",
        "edition": "08/28/24",
        "edition_file": "08-28-24",
        "md5": "d8acad0208840f5421f334b87f6d5b15",
        "fields": 159,
    },
    "I-129F": {
        "url": "https://www.uscis.gov/sites/default/files/document/forms/i-129f.pdf",
        "edition": "01/20/25",
        "edition_file": "01-20-25",
        "md5": "b06d316c0504a5133a548e5a6a7b6b8c",
        "fields": 445,
    },
}


def main() -> int:
    if len(sys.argv) < 2 or sys.argv[1] not in FORMS:
        print(f"usage: {sys.argv[0]} <{'|'.join(FORMS)}> [--out PATH]")
        return 2
    code = sys.argv[1]
    spec = FORMS[code]
    out = None
    if "--out" in sys.argv:
        out = pathlib.Path(sys.argv[sys.argv.index("--out") + 1])
    try:
        import pypdf
    except ImportError:
        print("pypdf is required: pip install pypdf cryptography")
        return 2

    print(f"Downloading {spec['url']} …")
    raw = urllib.request.urlopen(spec["url"], timeout=120).read()
    md5 = hashlib.md5(raw).hexdigest()
    print(f"downloaded {len(raw)} bytes, md5 {md5}")
    if md5 != spec["md5"]:
        print(
            "MD5 MISMATCH — USCIS has likely issued a new edition. "
            "STOP: re-verify the AcroForm mapping in "
            "src/lib/packetAssembly.ts against this new PDF and update "
            "src/lib/packetTemplates.ts before using it."
        )
        return 1

    tmp = pathlib.Path(f"/tmp/{code.lower()}-original.pdf")
    tmp.write_bytes(raw)
    reader = pypdf.PdfReader(str(tmp))
    if reader.is_encrypted:
        reader.decrypt("")
    footer = (reader.pages[0].extract_text() or "").replace("  ", " ")
    if spec["edition"] not in footer:
        print(
            f"EDITION MISMATCH — footer does not show {spec['edition']}. "
            "STOP and re-verify the mapping before use."
        )
        return 1
    # PdfWriter.append preserves the AcroForm structure (field tree +
    # widgets); a page-by-page add_page copy can lose field associations.
    writer = pypdf.PdfWriter()
    writer.append(reader)
    dest = out or pathlib.Path(f"/tmp/{code.lower()}-normalized.pdf")
    with open(dest, "wb") as fh:
        writer.write(fh)
    print(f"normalized copy written: {dest}")
    print(
        f"Upload it to the private vault bucket at "
        f"templates/{code}/{spec['edition_file']}.pdf "
        f"(expected pdf-lib field count: {spec['fields']})."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
