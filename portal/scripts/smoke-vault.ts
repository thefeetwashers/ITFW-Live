// Smoke — Keep-Your-Copy Vault (Dec 12, 2026, Expert Additions #6).
// Code-level only — no DB, no network. Run: npx -y tsx scripts/smoke-vault.ts
// Asserts: isolation fixtures (pure logic), participation re-check at
// download (source guard + fixture), receipt fixtures (separate fee
// lines, unpaid refused, other's refused), list shape (no storage
// fields), role gate source guards, and that the real surface has
// no example data.
import assert from "node:assert";
import { readFileSync } from "node:fs";
import {
  buildVaultDocuments, buildVaultReceipts, documentDownloadAllowed,
  receiptDownloadAllowed, receiptPdfLines,
  type VaultInvoiceRow,
} from "../src/lib/keepYourCopyVault";
import { renderReceiptPdf } from "../src/lib/receiptPdf";

let passed = 0;
function check(name: string, fn: () => void | Promise<void>) {
  return Promise.resolve(fn()).then(() => { passed += 1; console.log(`ok - ${name}`); });
}
const src = (p: string) => readFileSync(p, "utf8");

const CLIENT_A = "aaaaaaaa-0000-0000-0000-000000000001";
const CLIENT_B = "bbbbbbbb-0000-0000-0000-000000000002";
const CASE_A = "case-a"; const CASE_B = "case-b";
const inv = (over: Partial<VaultInvoiceRow>): VaultInvoiceRow => ({
  id: "inv-1", case_id: CASE_A, client_id: CLIENT_A, description: "Prepared With You — I-485",
  form_code: "I-485", service_fee_cents: 25000, uscis_fee_cents: 144000,
  status: "paid", paid_at: "2026-12-01T00:00:00Z", created_at: "2026-12-01T00:00:00Z", ...over,
});

async function main() {
  await check("list: only caller's own-case documents are listed (client B doc never appears)", () => {
    const docs = buildVaultDocuments(
      [
        { id: "d-a", case_id: CASE_A, file_name: "passport.pdf", vault_category: "Identity", review_status: "accepted", created_at: "2026-12-01" },
        { id: "d-b", case_id: CASE_B, file_name: "secret-b.pdf", vault_category: "Identity", review_status: "uploaded", created_at: "2026-12-02" },
      ],
      [{ id: CASE_A, forms: ["I-485"] }],
    );
    assert.strictEqual(docs.length, 1);
    assert.strictEqual(docs[0].id, "d-a");
    assert.strictEqual(docs[0].caseLabel, "I-485");
  });

  await check("list shape: metadata only — no storage path/bucket/signed-url field leaks", () => {
    const docs = buildVaultDocuments(
      [{ id: "d-a", case_id: CASE_A, file_name: "x.pdf", vault_category: "Identity", review_status: "uploaded", created_at: "2026-12-01" }],
      [{ id: CASE_A, forms: [] }],
    );
    const receipts = buildVaultReceipts([inv({})], CLIENT_A);
    for (const item of [...docs, ...receipts]) {
      const keys = Object.keys(item).join(",");
      assert.ok(!/storage|signedUrl|bucket|path/i.test(keys), `leaky keys: ${keys}`);
      assert.ok(!JSON.stringify(item).includes("storage_path"));
    }
    const route = src("src/app/api/vault/route.ts");
    const selectLine = route.split("\n").find((l) => l.includes(".select(") && l.includes("file_name")) ?? "";
    assert.ok(!selectLine.includes("storage_path") && !selectLine.includes("storage_bucket"), "list route must not select storage internals");
  });

  await check("download participation fixture: own case allowed, client B's case refused", () => {
    assert.strictEqual(documentDownloadAllowed(CLIENT_A, CLIENT_A), true);
    assert.strictEqual(documentDownloadAllowed(CLIENT_B, CLIENT_A), false);
    assert.strictEqual(documentDownloadAllowed(null, CLIENT_A), false);
  });

  await check("download route source guard: re-checks THIS document's case at download time + signed-url pattern", () => {
    const route = src("src/app/api/vault/download/route.ts");
    assert.ok(route.includes("documentDownloadAllowed"), "participation re-check used");
    assert.ok(route.includes('.from("cases")'), "case re-read at download time");
    assert.ok(route.includes("createSignedUrl"), "existing signed-url serving pattern");
    assert.ok(route.includes('role) !== "client"') || route.includes('!== "client"'), "client role gate");
    assert.ok(!route.includes("storage_path\":"), "storage path never returned");
    const list = src("src/app/api/vault/route.ts");
    assert.ok(list.includes('role !== "client"'), "list route refuses non-clients (preparer/attorney 403)");
    assert.ok(list.includes("resolveDiyCaller"), "bearer caller resolution");
  });

  await check("receipt fixtures: own paid → separate fee lines + PDF bytes; unpaid refused; other's refused", async () => {
    const [r] = buildVaultReceipts([inv({})], CLIENT_A);
    assert.ok(r && r.paid === true && r.totalCents === 169000);
    const lines = receiptPdfLines(r).join("\n");
    assert.ok(lines.includes("Our service fee: $250.00"), "our fee line separate");
    assert.ok(lines.includes("USCIS government fee: $1440.00"), "USCIS fee line separate");
    assert.ok(lines.includes("Total paid: $1690.00"));
    const pdf = await renderReceiptPdf(r);
    assert.ok(pdf.length > 200 && Buffer.from(pdf.slice(0, 5)).toString() === "%PDF-", "real PDF bytes");
    assert.strictEqual(receiptDownloadAllowed(inv({ status: "open" }), CLIENT_A), false, "unpaid refused");
    assert.strictEqual(receiptDownloadAllowed(inv({ client_id: CLIENT_B }), CLIENT_A), false, "another client's refused");
    assert.strictEqual(buildVaultReceipts([inv({ status: "open" })], CLIENT_A).length, 0, "unpaid never listed");
    assert.strictEqual(buildVaultReceipts([inv({})], CLIENT_B).length, 0, "other client lists nothing");
  });

  await check("surface: real card has honest empty state, no example data; page mounts it; portal mounts it by MembershipCreditCard", () => {
    const card = src("src/components/portal/KeepYourCopyVault.tsx");
    assert.ok(card.includes("Nothing here yet — documents from your cases will appear here"), "honest empty state");
    assert.ok(card.includes("/api/vault"), "reads the real route");
    assert.ok(!/EXAMPLE_|example-data|IOE0/.test(card), "no example data in the real branch");
    assert.ok(src("src/app/vault/page.tsx").includes("KeepYourCopyVault"), "/app/vault page mounts the card");
    const portal = src("src/app/portal/page.tsx");
    assert.ok(portal.includes("<KeepYourCopyVault />"), "client home mounts the real vault");
    assert.ok(portal.indexOf("<MembershipCreditCard />") < portal.indexOf("<KeepYourCopyVault />"), "mounted in the membership section");
  });

  console.log(`\nsmoke-vault: ${passed} checks passed`);
}
void main();
