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
