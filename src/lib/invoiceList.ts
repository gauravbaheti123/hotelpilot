import { supabase } from "@/integrations/supabase/client";
import { LIST_PAGE_SIZE } from "@/lib/listPage";

export interface InvoiceListFilters {
  propertyId: string; segment: "lodge" | "food" | "laundry";
  q?: string; status?: string; from?: string; to?: string; paymentMode?: string; audit?: boolean;
}
export interface InvoicePage<T> {
  rows: T[]; total: number; totals: { billed: number; paid: number; balance: number };
}
/** The Invoices screen needs counts, but not the monetary summary aggregates. */
export async function fetchInvoiceRowsPage<T>(filters: InvoiceListFilters, page: number): Promise<Pick<InvoicePage<T>, "rows" | "total">> {
  const { data, error } = await supabase.rpc("hp_invoice_list_rows_page" as any, {
    _property_id: filters.propertyId, _segment: filters.segment, _q: filters.q ?? "",
    _status: filters.status ?? "", _from: filters.from || undefined, _to: filters.to || undefined,
    _payment_mode: filters.paymentMode ?? "", _audit: filters.audit ?? false, _page: page,
  });
  if (error) throw error;
  const result = data as unknown as Pick<InvoicePage<T>, "rows" | "total"> | null;
  if (!result || !Array.isArray(result.rows) || !Number.isFinite(Number(result.total))) {
    throw new Error("Invoice results were incomplete. Please retry.");
  }
  return result;
}
export async function fetchInvoicePage<T>(filters: InvoiceListFilters, page: number): Promise<InvoicePage<T>> {
  const { data, error } = await supabase.rpc("hp_invoice_list_page", {
    _property_id: filters.propertyId, _segment: filters.segment, _q: filters.q ?? "",
    _status: filters.status ?? "", _from: filters.from || undefined, _to: filters.to || undefined,
    _payment_mode: filters.paymentMode ?? "", _audit: filters.audit ?? false, _page: page,
  });
  if (error) throw error;
  const result = data as unknown as InvoicePage<T> | null;
  if (!result || !Array.isArray(result.rows) || !Number.isFinite(Number(result.total)) || !result.totals) {
    throw new Error("Invoice results were incomplete. Please retry.");
  }
  return result;
}
/** Exports deliberately traverse every matching page, never just the screen. */
export async function collectInvoicePages<T>(read: (page: number) => Promise<InvoicePage<T>>): Promise<T[]> {
  const rows: T[] = [];
  for (let page = 1; ; page++) {
    const result = await read(page);
    if (page > 1 && !result.rows.length && rows.length < result.total) throw new Error("Invoice export was incomplete. Please retry.");
    rows.push(...result.rows);
    if (page * LIST_PAGE_SIZE >= result.total) {
      if (rows.length < result.total) throw new Error("Invoice export was incomplete. Please retry.");
      return rows;
    }
    if (result.rows.length !== LIST_PAGE_SIZE) throw new Error("Invoice export was incomplete. Please retry.");
  }
}
