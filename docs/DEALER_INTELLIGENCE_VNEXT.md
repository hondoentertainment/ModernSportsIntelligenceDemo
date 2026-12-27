# Dealer Intelligence VNext — six phases

MSI's private dealer intelligence route consolidates the reviewed intake and
dealer pilot without changing the existing collection schema or public SEO.

## Product acceptance

- **Recognition:** bounded eight-photo queue, two workers, duplicate image rejection, manual review, explicit acquisition and queue action, 50/500-sample benchmark gates and sport-qualified identity index. Authorized distinct real-card photos and actual results are still required; intake currently supports five sports.
- **Market:** existing licensed exact-variant/grade endpoint, observed volume/range/monthly median, target review, deterministic drafts and opt-in AI wording. Requires commercial entitlement, quota, allowlist and signed-in acceptance; no background alert or automatic mark.
- **Dealer OS:** recorded profitability and source-mark coverage, exact-variant inventory index, explicit show offer drafts and export, existing inventory and listing workflows. Requires dealer review of real sale records and time savings.
- **CardDugout:** existing physical lab plus read-only sequential receipt adapter with mismatch, duplicate, gap and location detection. Requires actual device/protocol, independently observed cards and firmware acceptance.
- **Performance:** user-input grading scenario, validated-format performance dataset import, descriptive correlation and gated Hoops Intel game-log lookup. Requires valid source mapping and authorized real data; Deep Seats export producer is not yet available.
- **Commercial:** anonymous consented roster draft, five-dealer target, self-attestation checklist and subscription scenario; existing billing page link. Requires independent sign-off, tenant isolation and checkout testing, pricing approval; no paid enrollment or customer messages.

All working drafts, photos, pricing results, offer scenarios and readiness
records stay in the route session. Export before navigation as appropriate.
Only an explicitly reviewed batch copy is written to the existing intake queue.
Changing account or demo boundary remounts the workspace. Public demo remote
requests remain disabled. No database migrations or new persistent user tables
are introduced.

## Preview configuration

The existing Card Hedge endpoint continues to require the existing commercial
entitlement, provider hard quota, preview-only enable flag, exact branch and
verified Supabase account UUID allowlist. It never accepts the automation
secret as participant authorization.

The Hoops Intel public recent-form contract is implemented in
`hondoentertainment/hoops-intel`, `api/player-form.ts`, with ESPN athlete ID and
up to ten regular-season game rows. The MSI connector does not forward any
caller credentials or card, fan, or account information. Enable only after
approval of source usage:

- `MSI_HOOPS_INTEL_PILOT_ENABLED=true`
- `MSI_HOOPS_INTEL_PILOT_BRANCH` = exact pilot Git branch
- `MSI_HOOPS_INTEL_PILOT_USER_IDS` = comma-separated approved Supabase UUIDs
- Vercel Preview only. Production and absent settings fail closed.

The source response verifies the ID, not the athlete name; the participant
must independently verify the mapping. The Deep Seats repository accessible
during implementation did not contain a live sports GraphQL contract. The
authorized export interface therefore supports both origins but does not
claim a live Deep Seats integration.

## Portable contracts

- **msi-variant-v1**: JSON tuple of format, normalized sport, normalized
  player, year, manufacturer, set, parallel and number. Grades and copies
  are separate; the existing provider identity key is unchanged.
- **msi-carddugout-receipt-v1**: device label, run ID, expected snapshot's
  `exportedAt`, and nonempty observations; each includes consecutive sequence
  starting at 1 plus independently collected CardDugout v1 placement fields:
  record ID, label, variant key, slab key and slot. Receipt comparison is
  not hardware attestation. Export a blank template from the device tab.
- **msi-performance-pairs-v1**: exact variant-grade key, source label
  (`hoops-intel` or `deep-seats`), independently mapped athlete source ID,
  athlete name, metric and unit, market source, and 6–500 nonduplicate
  ISO-date rows with finite metric value, positive sold median in USD and
  at least three observed sales. Use independently authorized non-overlapping
  periods; descriptive correlation is not a forecast. No personal fan data.

## Manual acceptance plan

1. Open protected preview `/dealer-intelligence`; demo should not invoke a
   real remote provider. Upload authorized JPEG/PNG/WebP images including one
   duplicate, one unsupported file, and one oversized file; inspect outcomes.
2. Run signed-in opted-in batch recognition on three to eight distinct
   specimens, correct each identity, enter actual cost, date, location and slab
   certificate if applicable; confirm duplicate cert rejection and queue
   capacity. No synthetic market mark or auto-filing.
3. Use the separate recognition pilot lab to record the first 50 distinct
   cards, then expand to 500. Compare actual assisted and manual times; targets
   are 95% initial exact, no unavailable/rejected results and 70% time
   reduction at expansion, not measured outcomes.
4. After licensing and quota approval, complete exact identity review and
   request a single sales lookup. Inspect coverage, date, source, outlier
   treatment and target status before any manual valuation decision.
5. Independently inspect the labeled fixture inventory. Load receipt with
   correct placements, then repeat with wrong slot, missing/extra ID,
   duplicate and sequence gap. A passing file does not prove the device.
6. Enter actual dealer economics with missing fields and compare calculation
   with receipts; show offer drafts do not change sale status.
7. Test signed-in Hoops connector with an approved account and mapped ID.
   Import six or more independently paired observations; mismatch, duplicate
   dates and unsupported sources must be rejected. Correlation is descriptive.
8. Establish five consenting dealers and independently review their evidence.
   Validate account switching, data deletion, billing test-mode entitlement
   and support process before authorizing production or paid onboarding.

Automated unit and browser tests use fixtures only. They do not establish
photo accuracy, commercial entitlement, real-device function, live source
availability, customer participation or revenue.

## Follow-up: resumable workflows and snapshot integrity

- The watch board is keyed by exact sport, variant, and grade, with a maximum of 200 targets. Targets may be exported and restored in the same account mode; imported files contain no provider observations. Duplicate and malformed target files are rejected. The current market review is manual and expires after 24 hours; no background calls, alerts, or market-data persistence are introduced.
- The recognition lab may restore one redacted checkpoint into an empty session, recalculating the summary from consecutive validated measurements. Demo and real-session files are not interchangeable. Operator attestation is required; imported rows are self-reported and cannot prove that specimens are distinct. Export before leaving and never merge multiple checkpoints.
- CardDugout V2 receipts include the expected manifest timestamp and lowercase SHA-256 of the UTF-8 compact JSON array `["msi-carddugout-snapshot-v2", format, exportedAt, records]`, where each ordered record is an array `[recordId, label, variantKey, slabKey, location]`. Export a V2 template from the device tab. A changed expected record or wrong digest is rejected. V1 files remain readable, but are explicitly timestamp-only. A digest is not a signature and does not authenticate the device.
- Physical reconciliation rejects malformed variant keys, raw copies with slab certs, and graded certs whose prefix does not match the recorded grader. Initial flags are indexed for efficient reconciliation of larger manifests.

The changes do not activate any paid provider, hardware transport, or commercial account.
