# Current tasks
- [x] Approved indexes: verify equivalents and pg_trgm location, apply three small batches, confirm 26 indexes; reuse seven existing list-index prefixes.
- [x] Invoices / Food / Laundry: 50-row joined server search, complete filtered totals, stable invoice ordering, URL state, full export, loading/error handling.
- [x] Bookings / Events: convert after invoice checks; preserve visibility, event ordering, stored amounts, and exact summaries.
- [x] Activity lookup: measured sequential scan; targeted composite index confirmed used.
- [x] Profile-read caching: user-keyed shared cache, refresh on save; navigation and profile-dialog tests passed.
- [x] Verification: live independent counts/totals for all five lists, no billing-row changes, unassigned-user protection, controlled before/after timings, 23 regression tests, compilation.
- [x] Earlier Guests / Housekeeping / Activity list changes retained.
- [x] Applied/skipped index inventory and honest benchmark written in .lovable/reviews/list-pagination.md.
- [ ] Reports conversion: explicitly held, waiting for individual approval.
- [ ] Remaining original broad Task 1 lists (Expenses, Stock Movements, Attendance, Communications, WhatsApp, Petty Cash, user lists): outside this approved five-list batch; require a scoped follow-up, especially for financial/grouped summaries.
- [x] Dashboard refresh and QZ retries left unchanged as requested.

# Current four-task request
- [x] Room 209: read-only booking/room/bill/payment/audit inspection. Paid ₹6,311 and previously numbered; no deletion permitted.
- [ ] Room 209: confirmed dummy booking/payment. Owner-authorized cancellation/void, no refund, reason "Dummy entry"; clean/available, no bill-number reuse, before/after verification.
- [ ] Person names: shared formatter, all person-name inputs, save-time triggers and regression tests.
- [ ] Old names: preview shown; user approved direct cleanup with reversible backup of old names. Preserve issued invoice names.
- [ ] Dashboard Rooms: needs-cleaning card only, cream SVG broom and accessible hover/long-press tooltip.
- [ ] Invoices: hide summary and use count-only paging without unused monetary aggregates.
- [ ] Checks: tests, compilation, browser checks, review and commit.
