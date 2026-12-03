# Money Ladder example — privacy move (Dec 3, 2026)

## What the founder asked

Only she may see the "Example — what 100 DIY clients can become, if
they choose the next step" page. No other person may see it.

## What was wrong

The example (100 × $25 = $2,500; 30 × $99 Review = +$2,970;
20 × $9.80/mo × 12 = +$2,352; 10 × $999 Bundle = +$9,990;
total $17,812) appeared FOUR times in the public static site
`static-site/index.html` — main fee area (~line 1200), the admin
view's "Money Ladder — How NIPTEI Earns" panel (~line 2511), the DIY
view (~line 3529), and the storefront/about area (~line 4817).
The static site's view switching is a plain JS class toggle
(`go(view)`) with NO gate on `#view-admin`: anyone could open
`immigration.niptei.com#admin` or read the page source, so even the
"admin" copy was public. The portal deliberately did NOT copy this
example (`portal/src/lib/reporting.ts`: the $17,812 table is not
copied anywhere in the portal; ReportingDashboard is real-records
only and is shown to preparers too), and the back-office page's role
is a client-side dropdown (`useState('preparer')` + `setRole`) — an
`isAdmin` check there would be cosmetic, so it was NOT used.

## What changed — 1. Static site (example removed)

`static-site/index.html` — the Example block (heading + intro
paragraph + `laddertable` table) removed from all four spots:

- Spot 1, main fee area (~line 1200): the gold-bordered card's
  `<h3>Example — …</h3>`, its "This is an example, not a promise
  and not a guarantee." intro paragraph, and the ladder table.
- Spot 2, admin view (~line 2511, `#adm-p-moneyladder`): the
  `<h4>Example — …</h4>`, its short intro paragraph, and the ladder
  table. The rest of the "Money Ladder — How NIPTEI Earns" panel
  stays — it lists public prices already shown elsewhere.
- Spot 3, DIY view (~line 3529): same block as spot 1.
- Spot 4, storefront/about area (~line 4817): same block as spot 1.
- The now-dead `.laddertable` CSS rule (line 345) was also removed.

KEPT, deliberately, in all four spots: the "Every honest way this
platform earns — and what you get for it" list that follows the
example (membership, Review, add-ons, family forms, renewals,
professional plans) — that is public pricing already shown elsewhere
on the site. No price, CTA, or anything else in the static site was
changed. The old root `index.html` was NOT recreated (it was deleted
in the restructure push; the canonical site is `static-site/`).

Grep proof (after the removal): zero occurrences of
"what 100 DIY clients can become", "17,812", and "laddertable" in
`static-site/index.html`. "Every honest way this platform earns"
still present 3×; "Money Ladder — How NIPTEI Earns" still present
3× (tab button, founder-overview text, panel title).

## What changed — 2. Portal (example behind the admin login)

The same example (same numbers, same "example, not a promise and
not a guarantee" wording) now lives in a SERVER-GATED admin surface:

- `portal/src/lib/adminVerifications.ts` — new
  `getMoneyLadderExample(caller)` + `MoneyLadderExample` types.
  The example data lives ONLY in this server-only lib, which is
  imported at runtime ONLY by API routes. The gate is the existing
  `requireAdmin` / `gateResult`: only role `'admin'` passes (401
  signed out, 403 any other role — including the founder's preparer
  account, role `'preparer'`, and a stored `'founder'` role). A
  non-admin error body never contains the example.
- `portal/src/app/api/admin/money-ladder/route.ts` (new) —
  GET mirrors the verifications/payments routes exactly:
  `resolveAdminCaller(req)` (Bearer <redacted> → account row read
  with the service-role client; a role in the request is never
  trusted) → `getMoneyLadderExample`. 200 `{ ok, example }` for
  admin; 401 no/invalid token; 403 not an admin; 501 Supabase not
  configured. No database read (the example is fixed arithmetic,
  not records).
- `portal/src/app/admin/money-ladder/page.tsx` (new) — client page
  mirroring `/admin/payments`: fetches the route with the session
  Bearer token and renders loading / signed-out / error / ready
  states. The page holds NO example text or figure (verified by
  smoke): it imports only the `MoneyLadderExample` TYPE, so nothing
  leaks through the client bundle. On ready it renders the card
  (title, disclaimer, 4-row table, $17,812 total) with a clear
  "not real records" note linking to Payments & Subscriptions for
  real records.
- Nav: a "Money Ladder (Example)" link was added to the admin nav
  on all five admin pages (`/admin/verifications`, `/admin/clients`,
  `/admin/payments`, `/admin/cases`, and the new page itself, where
  it is the active link).

No migration was needed (no database read or write).

## Verification

- `npx tsc --noEmit`: 0 errors. (An earlier run showed ONE error in
  `src/app/api/case-status/draft-email/route.ts(143,20)` — `Cannot
  find name 'getSupabase'` — in a file this build did NOT touch; the
  in-flight case-status save-fix build was mid-edit there at the
  time. A re-run after that build landed its fix shows 0 errors, and
  no file in this build has ever had a type error.)
- `npm run build`: exit 0. The new `/admin/money-ladder` page and
  `/api/admin/money-ladder` route are in the route table.
- `smoke-founder-routing-admin.ts`: 75/75 (was 59; new §9, 15
  checks, + 1 route 501 check in §7). The gate is EXECUTED, not
  asserted: admin → 200 with the exact four rows and the
  "$17,812 — not $2,500" total; preparer → 403 with no `example`
  in the body; client → 403 with no `example`; signed-out → 401;
  route with no token / garbage token → 401; route with Supabase
  unconfigured → 501. Page-source checks: the page fetches from
  the API route, holds no example figure, and imports the type
  only. Static-site checks: no example strings in
  `static-site/index.html`; the honest-earnings list is kept.
- `smoke-founder-routing-static.ts`: 14/14 — but only after a
  test-only fix: the smoke pins CTA labels to exact line numbers,
  and deleting 33 lines above them (1 CSS rule + 4 × 8-line example
  blocks) shifted every pinned line. The 24 pinned numbers were
  recomputed from the removal ranges and verified against the
  actual file (each label found on its new line, anchor still the
  founder URL). No CTA, price, or copy was changed — the numbers
  moved because lines above them were deleted.
- Full smoke suite: 40/40 (re-run after the line-number fix; the
  only failure in the first full run was the static smoke's stale
  line numbers, fixed above).
- Locked prices: `LOCKED_STRIPE_PRICE_COUNT` still 132.
- Founder exemption intact (untouched). No chatbot, no
  tax-preparer referral, no other static-site content changes.

## Live verification (after push + deploy)

1. Public site — open `https://immigration.niptei.com` and check
   all four views (main fee area, `#admin` Money Ladder tab, DIY
   view, storefront/about): the example heading, intro, and table
   are gone everywhere, including View Source (search the page
   source for "17,812" — no matches). The "Every honest way this
   platform earns" list is still there.
2. Portal — sign in as the admin (`nipteiapp@gmail.com`) and open
   `/admin/money-ladder`: the card shows with the four rows and the
   $17,812 total, labelled EXAMPLE, with the not-real-records note.
3. Portal — sign in as a preparer (e.g. the founder's preparer
   account `thefeetwashers@gmail.com`, slug `ernaj`) and open
   `/admin/money-ladder`: an "Admin access only" error, NO example
   content. Same for a signed-in client.
4. Portal — signed out, open `/admin/money-ladder`: the "Sign in
   as the admin" state, NO example content.
