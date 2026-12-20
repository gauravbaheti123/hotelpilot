import { beforeEach, describe, expect, it, vi } from "vitest";
const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));
import { fetchBookingPage, fetchBookingRowsPage } from "@/lib/bookingList";
beforeEach(() => rpc.mockReset());
describe("count-only booking lists", () => {
  it("preserves row amounts, filters and page without requiring financial summaries", async () => {
    const data = { rows: [{ total_amount: 100, balance_amount: -10 }], total: 51 };
    rpc.mockResolvedValue({ data, error: null });
    expect(await fetchBookingRowsPage("p", false, "Guest", "all", 2)).toEqual(data);
    expect(rpc).toHaveBeenCalledWith("hp_booking_list_rows_page", { _property_id: "p", _events: false, _q: "Guest", _status: "", _page: 2 });
  });
  it("keeps the original reusable financial-total query", async () => {
    const data = { rows: [], total: 0, totals: { billed: 0, paid: 0, balance: 0 } };
    rpc.mockResolvedValue({ data, error: null });
    expect(await fetchBookingPage("p", true, "", "confirmed", 1)).toEqual(data);
    expect(rpc).toHaveBeenCalledWith("hp_booking_list_page", expect.objectContaining({ _events: true, _status: "confirmed" }));
  });
  it("reports failed or incomplete pages", async () => {
    rpc.mockResolvedValue({ data: null, error: new Error("Denied") });
    await expect(fetchBookingRowsPage("p", true, "", "", 1)).rejects.toThrow("Denied");
    rpc.mockResolvedValue({ data: { total: 1 }, error: null });
    await expect(fetchBookingRowsPage("p", true, "", "", 1)).rejects.toThrow("incomplete");
  });
});
