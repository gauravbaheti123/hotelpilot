import { describe, expect, it, vi, beforeEach } from "vitest";
const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));
import { collectInvoicePages, fetchInvoicePage, fetchInvoiceRowsPage } from "@/lib/invoiceList";
import { profileQueryOptions } from "@/lib/profileQuery";
beforeEach(() => rpc.mockReset());
describe("invoice server pages", () => {
  it("uses count-only pages without requiring or requesting monetary totals", async () => {
    const data = { rows: [{ total_amount: 100, paid_amount: 80, balance_amount: 20 }], total: 125 };
    rpc.mockResolvedValue({ data, error: null });
    expect(await fetchInvoiceRowsPage({ propertyId: "p", segment: "laundry", q: "Outside", status: "settled" }, 2)).toEqual(data);
    expect(rpc).toHaveBeenCalledWith("hp_invoice_list_rows_page", expect.objectContaining({ _segment: "laundry", _q: "Outside", _status: "settled", _page: 2 }));
  });
  it("keeps full filtered totals, not totals from the 50 visible rows", async () => {
    const totals = { billed: 240400, paid: 192320, balance: 48080 };
    rpc.mockResolvedValue({ data: { rows: [{ total_amount: 100, paid_amount: 80, balance_amount: 20 }], total: 2404, totals }, error: null });
    const result = await fetchInvoicePage({ propertyId: "p", segment: "lodge", q: "GSTIN", status: "settled" }, 2);
    expect(result.totals).toEqual(totals);
    expect(rpc).toHaveBeenCalledWith("hp_invoice_list_page", expect.objectContaining({ _page: 2, _q: "GSTIN", _status: "settled", _segment: "lodge" }));
  });
  it("passes financial values through including negative credit and on-room balances", async () => {
    const data = { rows: [{ balance_amount: -389 }, { balance_amount: 0, is_complimentary: true }], total: 2, totals: { billed: 10, paid: 399, balance: -389 } };
    rpc.mockResolvedValue({ data, error: null });
    expect(await fetchInvoicePage({ propertyId: "p", segment: "food", audit: false }, 1)).toEqual(data);
  });
  it("exports the complete matching set rather than the visible page", async () => {
    const calls: number[] = [];
    const rows = await collectInvoicePages(async (page) => {
      calls.push(page);
      return { rows: Array.from({ length: page < 3 ? 50 : 25 }, (_, i) => (page - 1) * 50 + i), total: 125, totals: { billed: 0, paid: 0, balance: 0 } };
    });
    expect(calls).toEqual([1, 2, 3]); expect(rows).toHaveLength(125); expect(rows[124]).toBe(124);
  });
  it("rejects a failed later export page instead of returning partial rows", async () => {
    await expect(collectInvoicePages(async (page) => {
      if (page === 2) throw new Error("denied");
      return { rows: Array.from({ length: 50 }, (_, i) => i), total: 125, totals: { billed: 0, paid: 0, balance: 0 } };
    })).rejects.toThrow("denied");
  });
  it("rejects a short final page rather than claiming a complete export", async () => {
    await expect(collectInvoicePages(async () => ({ rows: [1], total: 10, totals: { billed: 0, paid: 0, balance: 0 } }))).rejects.toThrow("incomplete");
  });
  it("rejects incomplete responses", async () => {
    rpc.mockResolvedValue({ data: { rows: [], total: 10 }, error: null });
    await expect(fetchInvoicePage({ propertyId: "p", segment: "laundry" }, 1)).rejects.toThrow("incomplete");
  });
  it("never reuses another user's profile cache key", () => {
    expect(profileQueryOptions("a").queryKey).not.toEqual(profileQueryOptions("b").queryKey);
    expect(profileQueryOptions("a").staleTime).toBe(300000);
  });
});
