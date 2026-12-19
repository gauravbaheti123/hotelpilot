CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA extensions;
CREATE INDEX IF NOT EXISTS hp_folios_invoice_number_search ON public.folios USING gin (invoice_number extensions.gin_trgm_ops);
CREATE INDEX IF NOT EXISTS hp_folios_guest_name_search ON public.folios USING gin (guest_name extensions.gin_trgm_ops);
CREATE INDEX IF NOT EXISTS hp_folios_guest_company_search ON public.folios USING gin (guest_company extensions.gin_trgm_ops);
CREATE INDEX IF NOT EXISTS hp_folios_guest_gstin_search ON public.folios USING gin (guest_gstin extensions.gin_trgm_ops);
CREATE INDEX IF NOT EXISTS hp_segment_bills_bill_number_search ON public.segment_bills USING gin (bill_number extensions.gin_trgm_ops);
CREATE INDEX IF NOT EXISTS hp_segment_bills_guest_name_search ON public.segment_bills USING gin (guest_name extensions.gin_trgm_ops);