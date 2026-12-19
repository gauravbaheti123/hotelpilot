-- Applied in three verified batches. pg_trgm was absent and installed in extensions.
-- Reused existing property/date prefixes on folios, segment_bills, bookings, guests, payments, kot_orders, activity_log.
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA extensions;
CREATE INDEX IF NOT EXISTS hp_folios_invoice_number_search ON public.folios USING gin (invoice_number extensions.gin_trgm_ops);
CREATE INDEX IF NOT EXISTS hp_folios_guest_name_search ON public.folios USING gin (guest_name extensions.gin_trgm_ops);
CREATE INDEX IF NOT EXISTS hp_folios_guest_company_search ON public.folios USING gin (guest_company extensions.gin_trgm_ops);
CREATE INDEX IF NOT EXISTS hp_folios_guest_gstin_search ON public.folios USING gin (guest_gstin extensions.gin_trgm_ops);
CREATE INDEX IF NOT EXISTS hp_segment_bills_bill_number_search ON public.segment_bills USING gin (bill_number extensions.gin_trgm_ops);
CREATE INDEX IF NOT EXISTS hp_segment_bills_guest_name_search ON public.segment_bills USING gin (guest_name extensions.gin_trgm_ops);
CREATE INDEX IF NOT EXISTS hp_bookings_booking_number_search ON public.bookings USING gin (booking_number extensions.gin_trgm_ops);
CREATE INDEX IF NOT EXISTS hp_bookings_banquet_number_search ON public.bookings USING gin (banquet_number extensions.gin_trgm_ops);
CREATE INDEX IF NOT EXISTS hp_bookings_host_name_search ON public.bookings USING gin (host_name extensions.gin_trgm_ops);
CREATE INDEX IF NOT EXISTS hp_bookings_host_mobile_search ON public.bookings USING gin (host_mobile extensions.gin_trgm_ops);
CREATE INDEX IF NOT EXISTS hp_guests_name_search ON public.guests USING gin (name extensions.gin_trgm_ops);
CREATE INDEX IF NOT EXISTS hp_guests_mobile_search ON public.guests USING gin (mobile extensions.gin_trgm_ops);
CREATE INDEX IF NOT EXISTS hp_guests_email_search ON public.guests USING gin (email extensions.gin_trgm_ops);
CREATE INDEX IF NOT EXISTS hp_guests_company_search ON public.guests USING gin (company extensions.gin_trgm_ops);
CREATE INDEX IF NOT EXISTS hp_guests_gst_number_search ON public.guests USING gin (gst_number extensions.gin_trgm_ops);
CREATE INDEX IF NOT EXISTS hp_billing_companies_name_search ON public.billing_companies USING gin (name extensions.gin_trgm_ops);
CREATE INDEX IF NOT EXISTS hp_billing_companies_gstin_search ON public.billing_companies USING gin (gstin extensions.gin_trgm_ops);
CREATE INDEX IF NOT EXISTS hp_kot_orders_kot_number_search ON public.kot_orders USING gin (kot_number extensions.gin_trgm_ops);
CREATE INDEX IF NOT EXISTS hp_kot_orders_guest_name_search ON public.kot_orders USING gin (guest_name extensions.gin_trgm_ops);
CREATE INDEX IF NOT EXISTS hp_housekeeping_tasks_notes_search ON public.housekeeping_tasks USING gin (notes extensions.gin_trgm_ops);
CREATE INDEX IF NOT EXISTS hp_housekeeping_tasks_task_type_search ON public.housekeeping_tasks USING gin (task_type extensions.gin_trgm_ops);
CREATE INDEX IF NOT EXISTS hp_activity_log_reference_label_search ON public.activity_log USING gin (reference_label extensions.gin_trgm_ops);
CREATE INDEX IF NOT EXISTS hp_activity_log_user_name_search ON public.activity_log USING gin (user_name extensions.gin_trgm_ops);
CREATE INDEX IF NOT EXISTS hp_activity_log_action_type_search ON public.activity_log USING gin (action_type extensions.gin_trgm_ops);
CREATE INDEX IF NOT EXISTS hp_housekeeping_tasks_list_page ON public.housekeeping_tasks (property_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS hp_activity_log_lookup ON public.activity_log (property_id, action_type, reference_id, created_at DESC, id DESC);