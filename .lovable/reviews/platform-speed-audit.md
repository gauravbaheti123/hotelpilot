# Platform speed audit — findings only

No Task 2 recommendations were implemented. Task 1 is partially completed: Guests, Housekeeping tasks and Activity Log were changed; invoice-query/index proposals await approval. No hotel records or financial functions were changed.

## Evidence and limitations

Database statement statistics are cumulative, not timings from one visit and not necessarily representative of current caching. Fresh browser measurement was limited to the sign-in page. Signed-in list tests used a temporary test account with simulated network data, not staff permissions or real hotel data. Production route bundles and staff-navigation waterfall timing were not measured; do not treat development resource sizes as published bundle sizes.

Live table counts: 2,886 folios, 1,596 Food/Laundry segment bills, 4,611 guests, 16,472 activity entries. The existing invoice list's base selected fields total 1,005,354 JSON bytes across 2,404 undeleted folios before nested guest/room data and protocol overhead. This is a SQL serialization estimate, not measured transferred bytes. Existing fetch size 1,000 implies three sequential invoice page reads plus banquet visibility and dependent folio lookup(s); the list subsequently filters and sorts in the browser. Fifty rows replace whole-history downloads when the proposed Task 1 invoice query is installed.

Fresh local sign-in browser: DOMContentLoaded 114.3 ms; eight completed resources at the observation point; logo 206,924 encoded bytes, 145.2 ms; styles 178,842 encoded bytes, 32.9 ms; three font weights total 72,388 bytes. Load event was not complete. No page errors. This is a single local development observation, not a production benchmark or proof of whole-platform performance.

## Ranked findings

| Priority | Slow area and evidence | Proposed fix | Risk | Estimated gain / qualification |
|---|---|---|---|---|
| 1 | Invoice full-history download and nested room/guest joins. Historical query: 1,670 calls, mean 119.16 ms, max 1,091.26 ms, total 198.996 seconds. Current source fetches all 1,000-row pages before display. | Finish Task 1 read-only server pages/search and full-set aggregates; enrich only selected rows. | Medium: preserve invoice eligibility, banquet visibility, all permissions and aggregate meanings. **Financial display; no write logic.** | 50 vs 2,404 base rows: approximately 98% fewer rows initially; latency gain must be measured under staff permissions. |
| 2 | Food/Laundry full-history download. Historical statement: 458 calls, mean 166.21 ms, max 404.33 ms, total 76.125 seconds. Source reads every segment page then filters and sorts locally. | Finish Task 1 segment paging/search with preserved on-room-bill and complimentary balance semantics. | Medium; **financial display**, not payment logic. | Proportional to segment size; 1,596 total across both segments, not 1,596 per tab. No measured production gain. |
| 3 | Reports derive groups, totals, column filters and sorts in browser over full result sets. ReportDataTable iterates and renders all derived rows. Food/KOT loads bills with item joins, Item Sales aggregates locally, GST pulls folio charges. | Move report-specific aggregation/filter/sort to caller-permission-preserving queries; return 50 grouped rows; separate complete export reads. Never merely slice the existing report rows. | High correctness risk; **financial reporting**, approve each report conversion separately. | Potential large transfer/render reduction on long date ranges; not quantified without per-report timing. |
| 4 | Repeated activity-log lookups. Historical statement: 1,171 calls, mean 136.82 ms, max 1,361.96 ms; filters property + action_type + reference_id and orders created time. Existing indexes cover property/time and user/time, not this full pattern. | EXPLAIN concrete staff-scoped queries before adding a targeted composite index and batching/deduplicating lookup calls. | Low-to-medium; read performance only, additional storage/write overhead. | Unknown until query plan and call sources are measured; cumulative time 160.211 seconds suggests worthwhile investigation. |
| 5 | Dashboard refresh fan-out. Current source reloads on five table subscriptions with 400 ms debounce; 60 s fallback is already visibility-aware and skipped when realtime is live. Historical open-segment/item lookup: 6,532 calls, mean 10.81 ms. | Measure one dashboard update's requests; invalidate only affected data instead of full reloads if redundant reads are confirmed. | Medium/high operational risk; can change what staff see live. **Financial pending-charge display** must be isolated. | Unknown. Do not recommend removing current live refresh protection or blindly increasing its interval. |
| 6 | Profile read repeats per AppShell mount and when profile dialog opens/closes. Historical query: 3,593 calls, mean 14.88 ms, max 592.60 ms. Source uses an effect, not shared profile caching. | Cache profile by signed-in user and invalidate on profile save; keep session isolation. | Low. | Avoid repeated navigation/profile-dialog fetches; per-read historical DB mean about 15 ms, excluding network. |
| 7 | QZ connection attempts start on every AppShell mount and retry every 30 seconds, independent of document visibility. Source statically imports QZStatusIndicator. | Measure failed WebSocket work and initial bundle contribution before considering visibility-aware retries or delayed connection. Preserve established printer handling. | Medium printing compatibility risk; no financial logic. | Unknown; no physical printer or production bundle measurement. |
| 8 | Large growing lists outside minimum scope: Expenses, Stock Movements and Attendance History fetch all date-filtered rows; Communications caps at 200 and filters/counts locally; WhatsApp caps at 500 and groups conversations locally; Petty Cash caps at 1,000 and computes pending locally. | Include them in Task 1 using server pages and complete filtered summaries; grouped conversations need grouped pagination, not raw-message pages. | Varies: Expenses/Petty Cash/stock/payroll are **financial**, require preservation tests. | Large histories should transfer less; gains unmeasured. |
| 9 | Development sign-in logo is 206,924 bytes; styles 178,842 bytes; three font weights 72,388 bytes. | Compare production transfer/caching first, then optimize logo encoding/font weights only if significant. | Low appearance risk. | Modest likely contribution relative to full-history lists; no quantified published gain. |

## Checks that do not support a blanket change

Auth uses a shared Query entry with infinite freshness and no focus/reconnect refetch; permissions are property/user-keyed with five-minute freshness and focus refetch off; permission subscription is shared/ref-counted. The authenticated route caches its verified user in sessionStorage. These are already caching, not evidence of a per-component permission request bug. Historical role-permission statements (13,349 calls, mean 3.55 ms) and user-role statements (13,429 calls, mean 1.90 ms) alone do not prove a present navigation bottleneck.

Reminders already share Query caching, poll every 60 seconds and do not poll in background. Dashboard already uses realtime with visibility-aware fallback. No evidence yet justifies disabling either.

Production route-level chunking is not measured. The stack supports route code splitting; do not claim it is absent. Report exports already dynamically import export libraries. Audit production bundles before changing library loading.

Database RLS/function costs are not independently measured. has_permission, permitted_property_ids, banquet_visibility and dashboard_grid are security-definer functions, but that fact alone says nothing about per-row cost. Staff-scoped EXPLAIN and request tracing are required; no policy or privilege changes proposed.

## Page-change inventory

Changed: Guests (50-row pages, full-record search including GSTIN, stable created_at/id sort, exact count); Housekeeping Tasks/history (50-row pages, server notes/type/room search, existing priority then created_at/id order, unchanged task actions); Activity Log (existing 50-row paging strengthened, server text search, stable id tie-breaker, URL filters/page, date-filter resets, complete filtered export reads with explicit failures).

Held for approval: Lodge Invoices + Dashboard invoice embed + Food/Laundry bills, with read-only joined-query SQL shown; all proposed list indexes shown and not applied. Bookings and Banquet events remain unchanged: existing capped/merged search needs query-specific joined pagination and preservation of event visibility; they are not deliberately classified as small.

Pending large-list work, not exempted: cash/payment reports, remaining report tables, KOT activity/Food-KOT reports, Expenses, Inventory/Stock Movements, Attendance History, Communications, WhatsApp conversation lists, Petty Cash and platform user lists. No standalone Payments or Laundry history route was found; payments appear in reports/detail views, Laundry in shared invoice/charge screens. The single Food KOT detail route is not a growing list.

Deliberately not paginating: room dashboards/boards and calendars are spatial operational views, not record tables; their full visible room inventory must remain available. Booking/folio/event/KOT detail screens and editing dialogs show a single record and are outside list pagination. Property master selectors, status chips and settings panels are configuration/selection controls, not history tables; sizeable searchable master tables should be evaluated separately rather than assume they are always small. Restaurant monthly settlement screens use full-set calculations and must not be converted to partial client totals.

## Next approval checkpoints

1. Approve or hold the proposed Task 1 indexes and read-only invoice query shown in the chat cards.
2. Finish remaining Task 1 queries with per-page permission/visibility and full-set summary checks.
3. Choose individual Task 2 recommendations after reviewing evidence. No financial write/correction work is part of this request.
