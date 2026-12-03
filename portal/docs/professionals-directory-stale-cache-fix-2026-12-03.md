# /professionals directory showed "0 verified professionals" for a published, verified founder — stale Next.js Data Cache fix

Date: 2026-12-03. Local only — NOT pushed, NOT deployed. No Supabase data touched, no SQL run.

## Symptom (verified live Dec 3, 2026 ~11:38 AM EST)

- Founder's `accounts` row (thefeetwashers@gmail.com, id `925d6855-…`) is verified
  (`is_verified` true, `verification_status` verified).
- Founder's `professional_profiles` row (id `9a4f220b-…`, slug `ernaj`, role
  preparer) reads `is_published` true AND `subscription_status` active (set by
  SQL as a founder exemption — no payment).
- Storefront `https://immigration-niptei.vercel.app/p/ernaj` loads and shows
  "Verified & Listed", "Erna Julien", "Document Preparer — Clerical Only".
- Public directory `https://immigration-niptei.vercel.app/professionals` still
  shows "0 verified professionals" and does not list her (checked twice,
  including after a reload).

## Root cause — the server read was cached, not the database

The database is correct. The view is correct. The page served a stale empty
result from the Next.js Data Cache.

Deduction chain (each link has file + line evidence):

1. `/professionals` is a **Server Component** that queries the
   `public_profiles` view with the **anon key** —
   `portal/src/app/professionals/page.tsx` (~line 60): `getSupabase()` then
   `.from("public_profiles").select("id, slug, account_id, full_name, ...")`.
   `getSupabase()` (`portal/src/lib/supabase.ts:9-15`) returns an anon-key
   client (`NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_ANON_KEY`).
2. The view gate (`supabase/migrations/0013_itfw_public_profiles_view.sql:90-99`)
   is `is_published = true AND subscription_status = 'active' AND
   (role = 'preparer' OR accounts.is_verified = true)`, with
   `security_invoker = false` (line 106) and `GRANT SELECT to anon,
   authenticated` (line 109). The founder's row satisfies every clause.
   No other migration redefines the view (only 0001 and 0013 define it;
   0001's version lacks `account_id`/`full_name`, so a live 0001 view would
   make the page's query ERROR, not return 0 rows — and the page showed the
   "0 verified professionals" heading, not the load-error banner).
3. The storefront `/p/[slug]` (`portal/src/app/p/[slug]/page.tsx`) is a
   **client component** (`"use client"`) that queries the SAME view with the
   SAME anon client — and it shows her as listed. So the live view DOES
   return her row to anon callers. That rules out, with live evidence: the
   view definition, RLS/grants, the accounts join, and the flags.
4. The page's own filters cannot exclude her either:
   `portal/src/lib/verifiedDirectory.ts` `searchVerifiedProfessionals()`
   hardcodes `isPublished: true, subscriptionStatus: "active", isVerified:
   true` for every view row in the page mapping, and a plain visit passes no
   language/form/price/role filter. The only way to render 0 is an empty
   query result.
5. The remaining difference is runtime: the storefront fetch runs in the
   browser (no server cache); the directory fetch runs on the server, where
   **Next.js 14 caches `fetch` in Server Components indefinitely by
   default** (`force-cache`). supabase-js reads PostgREST with plain GET
   `fetch`, so it is cached. The app is Next `14.2.5`
   (`portal/package.json:1`), `next.config.js` sets no cache options, and a
   repo-wide grep finds NO `revalidate`, NO `cache: "no-store"`, and NO
   `unstable_noStore` anywhere in `portal/src` — the only cache-related
   exports are `dynamic = "force-dynamic"` on API routes, which forces
   dynamic rendering but does NOT disable the fetch Data Cache.
6. Timeline fits: the current deployment went live ~11:14 AM; the listing
   was published by SQL ~11:30s. A `/professionals` request in that window
   (the listing task was running then) cached the empty result, and every
   later request — including reloads — re-rendered the page with the same
   cached empty fetch. Reloads do not help: the Full Route Cache is bypassed
   for a dynamic route, but the Data Cache is not.

Ruled out: webhook-only population (the webhook,
`portal/src/lib/webhookRecords.ts:411-431`, flips `subscription_status` to
`active` and `is_published` to true on payment — but the view reads those
flags directly, so the SQL flip satisfies the gate without any webhook
event); a missing trigger (the view is a live query, nothing populates it);
a Stripe/customer-id requirement (no such condition exists in the view).

## Fix (1 line + comment, code only)

`portal/src/app/professionals/page.tsx` — added after the metadata block:

```ts
export const revalidate = 0;
```

With a comment explaining the Next 14 default and why `dynamic =
"force-dynamic"` alone would NOT fix it. Every request now reads the live
`public_profiles` view. No change to the query source, the view, the gate,
the webhook, or any price.

Same-class note (NOT fixed here, flagged for a follow-up sweep): 11 server
pages in `portal/src/app` call `getSupabase()` with no cache opt-out
(among them `/today`, `/preparer-dashboard`, `/student-dashboard`,
`/teacher-dashboard`, `/portal/smart-forms`, `/vault/shared/[token]`).
Only `/professionals` is fixed in this change, per the task scope.

## Verification (local, fake data only)

- `npx tsc --noEmit`: **0 errors**.
- `npm run build`: **0 errors**; `/professionals` now renders as **ƒ
  (Dynamic)** in the route table.
- `smoke-standout-five`: **65/65** (was 60; new §6, 5 checks — page exports
  `revalidate = 0`, no `force-static`, query source unchanged
  (`public_profiles`), a listed preparer appears with NO filters, honest
  listed total). Prices still **132** (asserted in the smoke).
- `smoke-fullstack-sweep`: **28/28**.
- `smoke-pro-discovery-google`: fails on its known pre-existing stale
  expectation ("gmail scope is exactly gmail.send"; real set is
  `[gmail.send, gmail.readonly]`, readonly added Dec 1 for the profile
  check). Unrelated to this change; left unchanged.

## Live verification needed after push + deploy

No dummy needed — the founder's own live row is the test. After the new
deployment is Ready:
1. Open `https://immigration-niptei.vercel.app/professionals` — it must list
   "Erna Julien / ernaj" as 1 verified professional (previously 0).
2. Open `https://immigration-niptei.vercel.app/p/ernaj` — storefront must
   keep showing "Verified & Listed".
3. Intake from `/p/ernaj` must still work (quote/order writes a lead row).

If /professionals still shows 0 after the new deployment, the next check is
the raw view in the SQL Editor (`select slug, full_name from
public.public_profiles;`) — if that returns her row, the fault is a stale
deployment still being served, not the query.
