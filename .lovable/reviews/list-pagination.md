# Applied list performance changes

The approved index batches and joined read-only functions are installed. Invoices, Food/Laundry, Bookings and Events now request 50 rows per page, search the entire matching history, and keep server-computed summaries independent of the selected page. Existing row policies and financial functions were not changed.

## Applied indexes

All text indexes use `extensions.gin_trgm_ops`; pg_trgm was absent and installed in `extensions`.

- `hp_folios_{invoice_number,guest_name,guest_company,guest_gstin}_search` (4)
- `hp_segment_bills_{bill_number,guest_name}_search` (2)
- `hp_bookings_{booking_number,banquet_number,host_name,host_mobile}_search` (4)
- `hp_guests_{name,mobile,email,company,gst_number}_search` (5)
- `hp_billing_companies_{name,gstin}_search` (2)
- `hp_kot_orders_{kot_number,guest_name}_search` (2)
- `hp_housekeeping_tasks_{notes,task_type}_search` (2)
- `hp_activity_log_{reference_label,user_name,action_type}_search` (3)
- `hp_housekeeping_tasks_list_page` on property/created time/id (1)
- `hp_activity_log_lookup` on property/action/reference/created time/id (1)

Total: 26 indexes. Each of the three batches was checked after application (6, then 15, then 26 total indexes).

## Proposed indexes skipped; existing prefixes reused

No existing index was removed. The existing prefixes support property/date browsing, with an explicit unique id tie-breaker in the query.

| Skipped proposal | Existing index reused |
|---|---|
| hp_folios_list_page | idx_folios_property_created |
| hp_segment_bills_list_page | idx_segment_bills_prop_segment |
| hp_bookings_list_page | idx_bookings_property_created |
| hp_guests_list_page | idx_guests_property_created |
| hp_payments_list_page | idx_payments_property |
| hp_kot_orders_list_page | idx_kot_orders_property_created |
| hp_activity_log_list_page | idx_activity_log_property_created |

## Invoice load comparison

Controlled local development browser test: temporary account, simulated identical 2,404-record Data API dataset, three full navigations in the same browser. Before: 11,936 / 8,803 / 9,335 ms. After: 2,210 / 674 / 634 ms. Median: **9.33 seconds → 0.67 seconds**, about **93% lower**. This measures browser transfer/render behavior with mocked requests; it is NOT a production/staff-network benchmark and does not measure index latency. The first run includes cold navigation costs.

A separate live read-only test used a temporary owner assignment (removed afterward), not the owner's own login. Live invoice query: 445 ms first page, 433 ms second page in the recorded run. 1,730 eligible numbered Lodge invoices, 1,562 Food bills, 34 Laundry bills, 1,606 visible Bookings and 303 Events were returned with exact full counts. Every set's totals matched independent reads of ALL permitted base rows; summaries stayed identical across pages. Two invoice pages were disjoint. A bill-number search found its target.

Activity plan changed from a 16,478-row sequential scan to `hp_activity_log_lookup`. Main table buffer reads fell from 997 to 14 for the sampled query. Recorded execution varied with database load (17.6 ms before including property lookup; 7.6 ms after using the already-known property). These are not strictly comparable latency benchmarks; the confirmed improvement is index use and reduced scanned data.

## Safety and verification

- Invoice-number descending order preserved globally, with deterministic created-time/id ties.
- Existing numbered-invoice eligibility and banquet visibility preserved.
- Room-billed and complimentary segment balances preserve prior display meanings; refunds/credit values pass through unchanged.
- Invoice Excel and audit export read every matching page; a later-page error or short response rejects rather than downloads a partial file. Browser download contained the last invoice and audit rows from a 125-record fixture.
- Browser checks exercised all five lists: page two, full-history search/reset, URL state, and unchanged full-set summaries.
- User-keyed profile reads were reused across internal navigation and profile opening; saving refreshed the shared entry.
- A signed-in account with no property assignment saw Access denied and all joined helpers returned no hotel records or totals. Anonymous execution grants are absent.
- Folios and segment bills had identical full-row hashes before and after the work: no hotel billing rows changed.
- 23 Vitest tests passed, including the existing split and QZ safeguards. Latest compilation passed.

## Held / not changed

Reports, dashboard refresh, QZ retry/printing behavior, financial functions, RLS policies, staff assignments, and hotel billing records remain unchanged. Other growing-list conversions from the original broader task remain outside this approved five-list batch; they are not claimed complete. The temporary verification role was removed.
