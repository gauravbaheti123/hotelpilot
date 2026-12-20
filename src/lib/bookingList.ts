import { supabase } from "@/integrations/supabase/client";
import type { InvoicePage } from "@/lib/invoiceList";
export async function fetchBookingPage<T>(propertyId: string, events: boolean, q: string, status: string, page: number): Promise<InvoicePage<T>> {
  const { data, error } = await supabase.rpc("hp_booking_list_page", {
    _property_id: propertyId, _events: events, _q: q, _status: status === "all" ? "" : status, _page: page,
  });
  if (error) throw error;
  const result = data as unknown as InvoicePage<T> | null;
  if (!result || !Array.isArray(result.rows) || !Number.isFinite(Number(result.total)) || !result.totals) throw new Error("Booking results were incomplete. Please retry.");
  return result;
}

/** Count-only page: original financial summaries remain available via fetchBookingPage. */
export async function fetchBookingRowsPage<T>(propertyId: string, events: boolean, q: string, status: string, page: number): Promise<{ rows: T[]; total: number }> {
  const { data, error } = await supabase.rpc("hp_booking_list_rows_page", {
    _property_id: propertyId, _events: events, _q: q, _status: status === "all" ? "" : status, _page: page,
  });
  if (error) throw error;
  const result = data as unknown as { rows: T[]; total: number } | null;
  if (!result || !Array.isArray(result.rows) || !Number.isFinite(Number(result.total))) throw new Error("Booking results were incomplete. Please retry.");
  return result;
}
