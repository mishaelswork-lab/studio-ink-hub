# State OG badge art direction

**Decision recorded:** OG eligibility is determined by original artist account signup time within the artist's verified Indian state/UT. Each state/UT has an independent permanent allowance of 150 badges.

## Product rules

- A qualifying artist must be in the earliest 150 genuine artist signups for their verified state/UT, ordered by the trusted server-written artist-profile creation timestamp `artists.created_at` (with a stable artist UUID tie-breaker). This represents when the artist application/profile was created; a customer's older account creation date must not make them an earlier artist signup.
- The badge is permanent once awarded. Deleting, suspending or deactivating an account must never free or recycle a slot.
- State assignment must be supported by trustworthy historical evidence and verified through a documented process. Never infer a state from IP address, current GPS, studio address, language, surname or an unverified free-text field.
- Existing accounts with missing/unverifiable state evidence must remain **unranked / pending verification** until resolved. They must not be pushed to the end of the queue merely because they verify late.
- New signups must choose and verify their state as part of artist onboarding before the allocation can be finalised. The server must atomically allocate a per-state position and enforce the 150 limit.
- State corrections require an audited admin process. A correction must recompute the affected state's historical ranking safely; it must not silently transfer or duplicate a badge.
- The badge must display the state/UT identity and its distinct emblem. Do not use political-party symbols, political leaders, campaign colours/slogans, disputed political iconography or a state/national flag as the badge artwork.
- Use a consistent premium ArtSpace badge system: near-black base, restrained gold rim, warm ivory/gold emblem, state/UT name, and a small "OG 01–150" marker. Keep emblems legible at compact profile sizes. The motif is cultural/geographic, not a claim of official government endorsement.
- Obtain cultural review for the selected motif and use original/licensed artwork. Avoid sacred imagery used decoratively or stereotypes.

## Proposed friendly emblem direction

These are creative starting points, not final approved symbols. Prefer a recognisable landmark, craft, nature or architecture motif and validate each before illustration.

| State / UT | Friendly emblem direction |
|---|---|
| Andhra Pradesh | Kondapalli toy-inspired friendly wooden craft motif |
| Arunachal Pradesh | Mountain sunrise and mithun silhouette |
| Assam | One-horned rhinoceros with a tea-leaf accent |
| Bihar | Madhubani-inspired fish and lotus geometry |
| Chhattisgarh | Bastar bell-metal-inspired bell motif |
| Goa | Lighthouse and coconut-palm coastal motif |
| Gujarat | Rann of Kutch-inspired patterned camel motif |
| Haryana | Surajkund-inspired pottery wheel |
| Himachal Pradesh | Himalayan cedar and mountain peak |
| Jharkhand | Sohrai-inspired elephant and leaf motif |
| Karnataka | Hampi stone chariot silhouette |
| Kerala | Chinese fishing-net coastal silhouette |
| Madhya Pradesh | Sanchi-inspired stupa dome silhouette |
| Maharashtra | Gateway of India-inspired arch |
| Manipur | Sangai deer silhouette |
| Meghalaya | Living root bridge silhouette |
| Mizoram | Cheraw bamboo pattern motif |
| Nagaland | Naga shawl-inspired geometric weave (non-sacred, reviewed) |
| Odisha | Konark wheel-inspired sun motif |
| Punjab | Phulkari-inspired flower geometry |
| Rajasthan | Hawa Mahal-inspired window arch |
| Sikkim | Kanchenjunga mountain and rhododendron |
| Tamil Nadu | Brihadeeswarar temple-vimana silhouette |
| Telangana | Charminar-inspired arch |
| Tripura | Neermahal-inspired lake-palace silhouette |
| Uttar Pradesh | Taj Mahal-inspired dome silhouette |
| Uttarakhand | Himalayan mountain and brahmakamal flower |
| West Bengal | Howrah Bridge-inspired arch |
| Andaman and Nicobar Islands | Cellular Jail-inspired arch with ocean wave |
| Chandigarh | Open Hand monument-inspired abstract hand (reviewed as civic art, not political messaging) |
| Dadra and Nagar Haveli and Daman and Diu | Coastal fort arch and palm |
| Delhi | India Gate-inspired arch |
| Jammu and Kashmir | Shikara on Dal Lake with mountain outline |
| Ladakh | Snow leopard and high-altitude mountain |
| Lakshadweep | Coral reef and sea turtle |
| Puducherry | French-quarter colonial balcony and seaside wave |

## Historical allocation and backfill — mandatory design before migration

The existing branch migration `20261205170000_artist_state_og_allocation_and_resubmit.sql` allocates a counter when a state is first supplied. That is **not** the approved historical-signup rule and must not be applied as-is.

Before replacing it, perform a read-only data inventory on the exact Tartspace project:
1. Confirm the canonical artist account join (`artists.user_id` to `auth.users.id`) and use trusted server-written `artists.created_at` as the artist signup event time. Inspect auth timestamps only as corroboration; do not substitute an older customer-account creation time for the artist signup time.
2. Identify whether any existing, timestamped and trustworthy artist state evidence exists in `artists`, `profiles`, onboarding/application records or audited admin records. Do not assume a field exists.
3. Measure coverage, duplicate/conflicting state claims, invalid state values and missing timestamps without exporting personal data.
4. Establish a documented verification path for artists whose state cannot be proven from existing records.
5. Stage a deterministic backfill ordered by `artists.created_at, artists.id`, separately per verified state/UT. Assign ranks 1–150 only; rank 151 onward remains non-OG. Preserve an auditable source/evidence reference for each state assignment without storing unnecessary identity documents.
6. Test tie-breaking, concurrency for new signups, corrections, deletion/non-reuse, and a legacy artist whose state is verified after the initial backfill. A late verification must trigger a controlled recomputation of that state's historic order, not simply allocate the next counter.
7. Do not deploy or migrate production until the backfill report, correction policy, migration replay and rollback strategy have been reviewed and separately approved.

## Status

- Product semantics confirmed by owner on 16 December 2026.
- Emblem directions are proposals, not approved final artwork.
- Historical state evidence inventory is not yet performed.
- Existing OG migration is incompatible with the confirmed historical-signup semantics and must be redesigned before staging or production use.
- No production database changes, account changes or deployments are authorised by this document.
