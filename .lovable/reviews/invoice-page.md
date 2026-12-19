# Applied invoice search and page query

The approved `hp_invoice_list_page` helper is installed and used by Lodge, Food and Laundry invoice lists, including the existing Dashboard invoice panel. It returns 50 rows, an exact count, and stored-value summaries across the full filtered set. It searches references, guests, phones, companies and GSTINs with escaped literal ILIKE matching. Numbered bills remain ordered by trailing bill number descending, then created time and unique id. Room details are attached only to selected rows.

It runs with the signed-in caller's existing table policies, not privileged access. Existing Lodge invoice eligibility, banquet visibility and segment on-room/complimentary balance display meanings are preserved. No financial functions, hotel records or policies changed. Anonymous execution is revoked explicitly.

Live checks independently read all permitted base rows and confirmed complete counts/totals, disjoint pages and successful bill search. An unassigned test account revealed no records or aggregates. Invoice and audit Excel exports include all matching pages and reject incomplete responses. See `list-pagination.md` for applied/skipped indexes, controlled browser timings and verification limitations; the implementation SQL is in `invoice-page.sql` with the subsequent explicit anonymous revoke in `booking-list-page.sql`.
