# Scan intake and physical inventory handoff

## Scope

Use the existing Scan & cert screen to review a card before placing it in a physical box. The queue shows the reviewed year, manufacturer, set, parallel, card number, grade, slab identifier, cost, purchase date, placement and match disclosure. Export the queued rows before filing or removing them.

The CSV is a reconciliation handoff, not an inventory write or marketplace listing. It does not include valuations. Parallel and placement are stored as structured queue fields and in the filed card's notes (no database migration). Cert providers without variant evidence show Unknown; the collector can correct it against the card. Existing saved queues without these optional fields still load. Changing the grade or parallel invalidates the matched comp.

Demo catalog photo matching is synthetic, not real image recognition. Public demo queue records are isolated from the collector queue, and the public demo collection remains read-only. Synthetic comps do not become signed-in holdings' market values. The offline developer demo can still use the synthetic tape.

## Pilot acceptance

- [ ] In a local demo, search the catalog for Jayson Tatum, confirm the Silver variant, review purchase price and assign Box 3 / B-12. Queue and export the CSV. Confirm the reviewed identity, placement, price and demo disclosure agree with the queue.
- [ ] Confirm a blank purchase price is rejected; an explicit zero is allowed. At 40 queued rows, confirm an extra row is rejected without losing existing rows.
- [ ] Confirm a second row with the same grader and cert is rejected, while the same player with a different slab or an ungraded copy is allowed.
- [ ] Start a new lookup, switch modes, or enter a different cert. Confirm the previous card cannot accidentally be filed as the new result.
- [ ] In a disposable authenticated test account, file one reviewed card and reload. Confirm its notes contain variant and placement, its basis is the entered cost, and a seeded comp has not become a real valuation.
- [ ] In a preview with public demo enabled, queue a demo card and export it; sign in to the test account and confirm the demo queue is not carried into the collector queue or collection.
- [ ] Exercise a failed inventory write and retry. Confirm only a successfully saved card leaves the queue, and a retry does not create a second copy.

For CardDugout, compare a small manually verified batch against the export and count mismatched variants, duplicate slab identifiers, missing rows and placement errors. Do not automate card movement until this physical test passes.

## Dealer workbench increment (draft pilot)

- Capture or upload a card photo and explicitly request AI recognition, then independently review the printed identity. Unreadable variant details remain unknown. Demo users do not send photos to an AI service.
- Confirm the six exact identity fields before requesting recent sold comparables. The Card Hedge commercial endpoint is server-only and disabled until licensing and credentials are verified. The old GET endpoint remains an offline stub, and the new pilot is blocked in Vercel production. Enable only within an access-controlled preview after agreeing to a cost cap.
- Export the versioned expected CardDugout JSON manifest; after a manual physical count, import an observed manifest with the same record IDs. Verify missing cards, unexpected cards, wrong variants, certificates, and slots. Import is read-only and does not control a physical sorter.
- Review duplicate and incomplete identity exceptions, copy listing drafts, and review portfolio attribution. No listings are posted and no market values are written automatically.
- Export a pilot scorecard with a physical count, elapsed minutes, match coverage, and exceptions. Do not start billing or enroll customers using this scorecard.

### Remaining operational acceptance

1. Test actual front and slab photographs on a signed-in physical device, including glare, unreadable numbers, and lookalike parallels.
2. Obtain licensed data access and verify provider currency, identity, grade, sold dates, evidence links, coverage, and rate limits against real results. The adapter intentionally rejects ambiguous responses.
3. Validate the handoff against actual CardDugout hardware and reconcile independent physical counts. A JSON contract alone is not a hardware integration.
4. Run full CI including dependency audit and browser tests; resolve security findings without suppressing the gate.
5. Measure precision, false acceptance, time per card and count accuracy with consenting pilot dealers before introducing subscription billing.

## Operational pilot lab

Open `/dealer-pilot` from the dealer workbench in the protected preview.

1. Consent to using your own or authorized photos through the configured AI provider. Use a phone camera and at least 50 distinct low-value sleeved cards. Include similar parallels (including ambiguous variations), raw cards, and graded slabs. Independently check and enter all six printed identity fields and grade before recognition; ground truth is frozen during each attempt.
2. Measure a manual identification baseline for the same card. Record actual photo capture plus independent review/correction time, excluding the measured AI wait. Record failures as unavailable and failed final physical reviews as rejected. No failed attempt becomes a sample success.
3. Export the redacted recognition report before leaving the session. It contains field categories, outcomes, and timings, not card identities or photos. Proposed engineering gates: at least 50 distinct specimens, 95% initial exact identity (including grade), no rejected or unavailable samples, and assisted time below manual time. These are acceptance criteria, not achieved results.
4. Export an expected CardDugout manifest in the workbench. Label each physical copy with its record ID and place it in a hand-indexed tray. Enter or use a keyboard-wedge scanner for actual IDs and slab certificates; independently observe the actual printed variant and location. Unknown variants and missing graded certificates cannot be confirmed. Wrong or duplicate IDs, slots and certificates are retained for review.
5. Export the observed manifest and aggregate reconciliation scorecard. Confirm every expected card independently, with no unresolved exceptions. The manual hand-indexed prototype has no motor, firmware, or device transport yet; do not treat this trial as physical hardware integration.
6. Invite an informed, consenting dealer to repeat the same workflow. Agree on permissible evidence, time/cost caps and pilot exit criteria; no automatic billing or account enrollment.

### Card Hedge limited preview activation

Do not activate without commercial API entitlement, a provider-side quota or spending cap, and consenting pilot accounts. Set the following server-only Vercel variables for only the protected pilot preview branch. The endpoint refuses production, other preview branches, accounts outside the explicit allowlist, automation secrets, and missing configuration.

- `CARD_HEDGE_API_KEY`: provision the licensed credential directly in Vercel Secrets; never include it in code, exports, or messages.
- `MSI_CARD_HEDGE_LICENSED_PILOT`: `true` only once entitlement and quota are verified.
- `MSI_CARD_HEDGE_PILOT_BRANCH`: exact protected preview Git branch.
- `MSI_CARD_HEDGE_PILOT_USER_IDS`: comma-separated verified Supabase pilot account UUIDs. Do not use email addresses.

Use a separate preview data environment and leave Vercel Deployment Protection on. Verify distinct evidence links, grade, currency, dates, exact variant and provider coverage on authorized queries before any release. In-process per-account throttling is not a global spending cap. Disable the pilot flag after the trial and redeploy the preview so subsequent requests use the disabled configuration. No production activation, account enrollment, automated marketplace posting, or payment is part of this build.
