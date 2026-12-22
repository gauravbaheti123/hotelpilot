# Current tasks
- [x] Room 303 → 103: fix departed-stay false overlap across shifts/availability/owner corrections; mark live checkout segments ended without rewriting shifted history.
- [x] Execute requested shift through authenticated room-shift call; live dashboard confirms Room 103 occupied, Room 303 vacant/dirty and ₹3,420 unchanged.
- [x] Verify departure/real-conflict regressions, compilation and temporary-account cleanup: 48 Vitest tests and 8 read-only SQL cases passed; build OK. Checked through a temporary account; audit actor retained, temporary hotel role removed. No historical bulk backfill performed.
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
- [x] Room 209: audited dummy cancellation and payment deletion, no refund. Room vacant/clean; original assigned number retained on zero-value voided folio. Food and dummy-only master bills neutralized, event assignment removed, dummy guest hidden.
- [x] Database verification: no current occupant or active target stay; no payment; cash reduced exactly ₹6,311; unrelated rooms/bookings/billing records and numbering counters unchanged within correction transaction.
- [x] Person names: shared formatter, person-only inputs and save-time triggers including contacts; deliberate owner name edits only, preserving untouched issued invoice snapshots.
- [x] Historical cleanup: 2,820 guest names backed up and corrected; zero eligible open-booking host changes. Billing records verified unchanged by cleanup.
- [x] Dashboard Rooms: cream SVG broom, no printed state text, accessible hover/long-press tooltip; fixed foreground contrast and tooltip close behaviour. Other states unchanged.
- [x] Invoices: no summary, count-only pages; original full-total helper retained, pagination/search/filters and complete Excel export verified.
- [x] Verification: 42 tests, compilation, live Room 209 and save-trigger checks, isolated card/search/export checks; review findings fixed. Temporary test assignments removed.
- [x] Undo Checkout explained only; function left unchanged as explicitly requested.

# Room card and list-summary styling request
- [x] Room-tab card styling and popup sentence removal, preserving states and actions.
- [x] Audit all list financial summaries and remove display and unused aggregation calls.
- [x] Check laptop/tablet cards, tooltips, navigation, list paging and regression suite.
- [x] 45 regression tests passed; browser checks used a temporary account with isolated network fixtures and no real record writes. Existing pending red contrast is preserved as requested (4.4:1 against default green); real-data RPC parity was not checked because read access cannot execute those functions.

# Fixed Room-tab grid and occupied spacing
- [x] Fixed 7/4/2 columns and equal 168px cards; occupied content spaced with bottom balance.
- [x] Verify 1366px, 1822px, tablet and phone layouts, popups and LIVE; preserve all other behavior.
- [x] Browser fixtures verified both floor grids, all-state 168px heights, one-line dates, bottom balance and non-overlapping food chip at 1366/1822/768/390px; popup, tooltip and LIVE checks passed. All 45 tests passed.

# Occupied Room-tab chip and dates
- [x] Move unchanged amber food chip to room-number row and use two larger date lines; retain all other states and logic.
- [x] Temporary-test-user browser checks passed at 1366/1822/768/390px with isolated fixtures: with/without food, long names, 13px two-line dates, no overflow or chip/number overlap, 168px heights, 7/4/2 columns, popups and LIVE. Compilation and all 45 regression tests passed; no hotel data changed.

# Food/Laundry card alignment
- [x] Match Food/Laundry and Tables grids, card sizing, spacing and soft highlights; update legend only.
- [x] Temporary-test-user fixtures passed 1366/1822/768/390/1280px: 7/4/2 grids on both floors and Tables, 168px heights, guest truncation, bottom content, original menus/punch dialogs, Walk-in Sale, LIVE and unchanged Room date markup. All 45 tests and compilation passed; text contrast 6.05:1 or better. No hotel-data changes.
- Observed separate interaction limitation: closing a punch dialog opened from a room menu left body pointer-events none in the isolated browser check; subsequent tab checks used a reload. Actions/interaction code were deliberately unchanged per visual-only scope; dismissal continuity is not certified.
