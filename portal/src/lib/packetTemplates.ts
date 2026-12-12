// USCIS packet template registry — VERIFIED template provenance.
// ============================================================================
// Packet assembly (back-office #10, Dec 12, 2026) fills REAL official
// USCIS PDFs. This file is the provenance record for every template the
// assembly engine is allowed to use:
//
//   form code, edition AS PRINTED on the PDF footer, official source URL,
//   retrieval date, verification date + method, MD5 of the ORIGINAL
//   encrypted download, and the AcroForm terminal-field count of the
//   normalized copy pdf-lib can read.
//
// TEMPLATE FACTS THAT SHAPE THIS DESIGN (verified Dec 12, 2026):
//  * Every current USCIS fillable PDF is AES-encrypted with an EMPTY user
//    password and carries an XFA hybrid layer. pdf-lib (1.17.1 and
//    latest) FAILS to load the originals ("Expected instance of PDFDict,
//    but got instance of undefined") — even with ignoreEncryption.
//  * pypdf (with cryptography) opens them with the empty password and
//    writes a decrypted copy; the decrypted copy loads cleanly in
//    pdf-lib and its AcroForm fields fill normally. Filling + flattening
//    removes the XFA concern for the printed paper packet.
//  * THEREFORE the vault must hold the DECRYPTED/NORMALIZED copy, never
//    the raw download. Ingest procedure (scripts/ingest-uscis-template.py):
//      1. Download the official PDF from the source URL below.
//      2. Check the MD5 against `originalMd5` and the footer edition
//         against `editionAsPrinted` — a mismatch means USCIS issued a
//         new edition and the field mapping MUST be re-verified before
//         use (an unverified mapping does not ship).
//      3. Run the ingest script (pypdf, empty password) to produce the
//         normalized copy; confirm its pdf-lib terminal field count
//         equals `acroFormFieldCount`.
//      4. Upload the normalized copy to the private vault bucket at
//         `storagePath` (vault/templates/<FORM>/<edition-file>.pdf).
//    The official PDFs are NEVER committed to this repo and NEVER placed
//    in the public bundle — the private `vault` bucket is the only store,
//    the same pattern the codebase already uses for private files.
//
// OUR LAW: packets are assembled for PAPER filing only. The platform
// prepares the packet; the client/attorney reviews, signs, and mails it.
// Nothing is ever e-filed inside a client's USCIS account and no client
// USCIS credentials are ever held.
// ============================================================================

import { templateStoragePath } from "./uscisFieldMappings";

export interface PacketTemplateRecord {
  formCode: string;
  /** Edition exactly as printed in the PDF footer, e.g. "04/22/26". */
  editionAsPrinted: string;
  /** Edition string used as the vault file name (MM-DD-YY). */
  editionFileName: string;
  /** Official uscis.gov URL the template was downloaded from. */
  sourceUrl: string;
  /** ISO date the official PDF was downloaded. */
  retrievedOn: string;
  /** ISO date the AcroForm mapping was verified against this PDF. */
  mappingVerifiedOn: string;
  /** How verification was done — never claim more than this. */
  verificationMethod: string;
  /** MD5 of the ORIGINAL (encrypted) official download. */
  originalMd5: string;
  /** Page count of the official PDF. */
  pageCount: number;
  /**
   * Terminal AcroForm field count pdf-lib reports on the NORMALIZED
   * (decrypted) copy. PDF417BarCode fields are included in this count
   * and are never mapped.
   */
  acroFormFieldCount: number;
  /** Vault storage path of the normalized copy. */
  storagePath: string;
}

const VERIFY_METHOD =
  "Downloaded the official PDF from uscis.gov; dumped every AcroForm field " +
  "with pdf-lib and every widget (page, rectangle, checkbox on-value, " +
  "dropdown options) with pypdf; correlated each mapped widget to the " +
  "printed item text by page position; proved the mapping by filling a " +
  "fictional EXAMPLE person and reading the produced PDF's text back.";

export const PACKET_TEMPLATES: Record<string, PacketTemplateRecord> = {
  "I-131": {
    formCode: "I-131",
    editionAsPrinted: "04/22/26",
    editionFileName: "04-22-26",
    sourceUrl: "https://www.uscis.gov/sites/default/files/document/forms/i-131.pdf",
    retrievedOn: "2026-12-12",
    mappingVerifiedOn: "2026-12-12",
    verificationMethod: VERIFY_METHOD,
    originalMd5: "89ae43cca16be6cf408c0c1a5518b25e",
    pageCount: 13,
    acroFormFieldCount: 341,
    storagePath: templateStoragePath("I-131", "04-22-26"),
  },
  "I-751": {
    formCode: "I-751",
    editionAsPrinted: "04/01/24",
    editionFileName: "04-01-24",
    sourceUrl: "https://www.uscis.gov/sites/default/files/document/forms/i-751.pdf",
    retrievedOn: "2026-12-12",
    mappingVerifiedOn: "2026-12-12",
    verificationMethod: VERIFY_METHOD,
    originalMd5: "07d1f33095e5b08d8ae915c8a71607d0",
    pageCount: 11,
    acroFormFieldCount: 329,
    storagePath: templateStoragePath("I-751", "04-01-24"),
  },
  "I-539": {
    formCode: "I-539",
    editionAsPrinted: "08/28/24",
    editionFileName: "08-28-24",
    sourceUrl: "https://www.uscis.gov/sites/default/files/document/forms/i-539.pdf",
    retrievedOn: "2026-12-12",
    mappingVerifiedOn: "2026-12-12",
    verificationMethod: VERIFY_METHOD,
    originalMd5: "d8acad0208840f5421f334b87f6d5b15",
    pageCount: 7,
    acroFormFieldCount: 159,
    storagePath: templateStoragePath("I-539", "08-28-24"),
  },
  "I-129F": {
    formCode: "I-129F",
    editionAsPrinted: "01/20/25",
    editionFileName: "01-20-25",
    sourceUrl: "https://www.uscis.gov/sites/default/files/document/forms/i-129f.pdf",
    retrievedOn: "2026-12-12",
    mappingVerifiedOn: "2026-12-12",
    verificationMethod: VERIFY_METHOD,
    originalMd5: "b06d316c0504a5133a548e5a6a7b6b8c",
    pageCount: 12,
    acroFormFieldCount: 445,
    storagePath: templateStoragePath("I-129F", "01-20-25"),
  },
};

/** Forms whose packet assembly mapping is VERIFIED (this build). */
export const PACKET_ASSEMBLY_FORMS = Object.keys(PACKET_TEMPLATES);

export function packetTemplateFor(formCode: string): PacketTemplateRecord | null {
  return PACKET_TEMPLATES[formCode] ?? null;
}
