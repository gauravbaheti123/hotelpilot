# Proposed list indexes

These are proposed, not applied. Existing permissions and billing calculations remain unchanged. Ordered indexes support 50-row pages; trigram indexes support partial text search. Trade-off: additional storage and modest write overhead. Existing shorter indexes remain untouched.

Before applying, verify the extension location and resolve its operator class using that schema. Read-only, caller-permission-preserving search/aggregate functions for joined lists will be submitted separately before applying; invoice, booking and report searches cannot safely be reduced to searches of the visible page.

```sql
-- Proposed only: no application yet. No rows, policies, or financial functions change.
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public;
CREATE INDEX IF NOT EXISTS hp_folios_list_page ON public.folios (property_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS hp_segment_bills_list_page ON public.segment_bills (property_id, segment, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS hp_bookings_list_page ON public.bookings (property_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS hp_guests_list_page ON public.guests (property_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS hp_payments_list_page ON public.payments (property_id, paid_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS hp_kot_orders_list_page ON public.kot_orders (property_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS hp_housekeeping_tasks_list_page ON public.housekeeping_tasks (property_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS hp_activity_log_list_page ON public.activity_log (property_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS hp_folios_invoice_number_search ON public.folios USING gin (invoice_number gin_trgm_ops);
CREATE INDEX IF NOT EXISTS hp_folios_guest_name_search ON public.folios USING gin (guest_name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS hp_folios_guest_company_search ON public.folios USING gin (guest_company gin_trgm_ops);
CREATE INDEX IF NOT EXISTS hp_folios_guest_gstin_search ON public.folios USING gin (guest_gstin gin_trgm_ops);
CREATE INDEX IF NOT EXISTS hp_segment_bills_bill_number_search ON public.segment_bills USING gin (bill_number gin_trgm_ops);
CREATE INDEX IF NOT EXISTS hp_segment_bills_guest_name_search ON public.segment_bills USING gin (guest_name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS hp_bookings_booking_number_search ON public.bookings USING gin (booking_number gin_trgm_ops);
CREATE INDEX IF NOT EXISTS hp_bookings_banquet_number_search ON public.bookings USING gin (banquet_number gin_trgm_ops);
CREATE INDEX IF NOT EXISTS hp_bookings_host_name_search ON public.bookings USING gin (host_name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS hp_bookings_host_mobile_search ON public.bookings USING gin (host_mobile gin_trgm_ops);
CREATE INDEX IF NOT EXISTS hp_guests_name_search ON public.guests USING gin (name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS hp_guests_mobile_search ON public.guests USING gin (mobile gin_trgm_ops);
CREATE INDEX IF NOT EXISTS hp_guests_email_search ON public.guests USING gin (email gin_trgm_ops);
CREATE INDEX IF NOT EXISTS hp_guests_company_search ON public.guests USING gin (company gin_trgm_ops);
CREATE INDEX IF NOT EXISTS hp_guests_gst_number_search ON public.guests USING gin (gst_number gin_trgm_ops);
CREATE INDEX IF NOT EXISTS hp_billing_companies_name_search ON public.billing_companies USING gin (name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS hp_billing_companies_gstin_search ON public.billing_companies USING gin (gstin gin_trgm_ops);
CREATE INDEX IF NOT EXISTS hp_kot_orders_kot_number_search ON public.kot_orders USING gin (kot_number gin_trgm_ops);
CREATE INDEX IF NOT EXISTS hp_kot_orders_guest_name_search ON public.kot_orders USING gin (guest_name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS hp_housekeeping_tasks_notes_search ON public.housekeeping_tasks USING gin (notes gin_trgm_ops);
CREATE INDEX IF NOT EXISTS hp_housekeeping_tasks_task_type_search ON public.housekeeping_tasks USING gin (task_type gin_trgm_ops);
CREATE INDEX IF NOT EXISTS hp_activity_log_reference_label_search ON public.activity_log USING gin (reference_label gin_trgm_ops);
CREATE INDEX IF NOT EXISTS hp_activity_log_user_name_search ON public.activity_log USING gin (user_name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS hp_activity_log_action_type_search ON public.activity_log USING gin (action_type gin_trgm_ops);
```
