import { describe, expect, it } from "vitest";
import { assignSplitCharges, buildSplitUnits, readFreshSplitSnapshot, splitCoverageError, type SplitCharge } from "../lib/splitSnapshot";
import { recomputeFolio } from "../lib/billing";

function charge(id: string, amount: number, extra: Partial<SplitCharge> = {}): SplitCharge {
  return { id, amount, charge_type: "room", description: "Room night", qty: 1,
    rate: amount, gst_rate: 5, gst_amount: amount * 0.05, ...extra };
}

function fixture(initial: SplitCharge[], initialTotal: number) {
  let rows = initial;
  let folio = { id: "parent", status: "open", is_deleted: false, total_amount: initialTotal };
  let failure: Error | null = null;
  let pageCap = 1000;
  const client = { from: (table: string) => {
    const query: any = {
      select: () => query, eq: () => query, or: () => query, order: () => query,
      range: async (from: number, to: number) => ({
        data: rows.slice(from, Math.min(to + 1, from + pageCap)), error: failure,
      }),
      single: async () => ({ data: table === "folios" ? folio : null, error: failure }),
    };
    return query;
  } } as unknown as Parameters<typeof readFreshSplitSnapshot>[0];
  return {
    client,
    change: (next: SplitCharge[], total: number) => { rows = next; folio = { ...folio, total_amount: total }; },
    fail: () => { failure = new Error("Read failed"); },
    cap: (n: number) => { pageCap = n; },
  };
}

describe("confirmation-time split snapshot", () => {
  it("uses current charges after another tab removes the two extra room nights (₹7,663)", async () => {
    const room = charge("room", 14596, { qty: 4, charged_on: "2026-12-14" });
    const food = charge("food", 85.74, { charge_type: "food", gst_amount: 4.29, segment_bill_ref: "water" });
    const extra1 = charge("extra1", 3649);
    const extra2 = charge("extra2", 3649);
    const db = fixture([room, food, extra1, extra2], 23079);
    const opened = await readFreshSplitSnapshot(db.client, "parent");
    const assignment = Object.fromEntries(buildSplitUnits(opened.charges).map((u) => [u.id, u.kind === "food" ? 1 : 0]));
    db.change([room, food], 15416); // Another tab legitimately removes two nights.
    const current = await readFreshSplitSnapshot(db.client, "parent");
    const bills = assignSplitCharges(current.charges, assignment, 2);
    expect(current.folio.total_amount).toBe(15416);
    expect(bills.flat().map((c) => c.id)).not.toContain("extra1");
    expect(bills.flat().map((c) => c.id)).not.toContain("extra2");
    const totals = bills.map((items) => recomputeFolio(items, "gst").total_amount);
    expect(totals).toEqual([15326, 90]);
    expect(totals.reduce((sum, n) => sum + n, 0)).toBe(15416);
    expect(splitCoverageError(current.charges, bills)).toBeNull();
    expect(opened.folio.total_amount - current.folio.total_amount).toBe(7663);
  });

  it("uses fresh amounts, GST, and newly added charges while preserving assignments", async () => {
    const db = fixture([charge("room", 100)], 105);
    await readFreshSplitSnapshot(db.client, "parent");
    db.change([charge("room", 200), charge("food", 50, { charge_type: "food" })], 263);
    const current = await readFreshSplitSnapshot(db.client, "parent");
    const bills = assignSplitCharges(current.charges, { room: 1 }, 2);
    expect(bills[1]?.map((c) => c.amount)).toEqual([200, 50]);
  });

  it("does not fall back to the old bill when the fresh read fails", async () => {
    const db = fixture([charge("room", 100)], 105);
    await readFreshSplitSnapshot(db.client, "parent");
    db.fail();
    await expect(readFreshSplitSnapshot(db.client, "parent")).rejects.toThrow("Read failed");
  });

  it("reads all charges even when the service returns short pages", async () => {
    const db = fixture([charge("1", 10), charge("2", 20), charge("3", 30)], 63);
    db.cap(1);
    const current = await readFreshSplitSnapshot(db.client, "parent");
    expect(current.charges.map((c) => c.id)).toEqual(["1", "2", "3"]);
  });

  it("conserves nightly amounts, tax, and discounts exactly during expansion", () => {
    const source = charge("room", 100, { qty: 3, gst_amount: 5, discount_amount: 10, charged_on: "2026-12-14" });
    const bills = assignSplitCharges([source], { "room:n0": 1 }, 2);
    expect(bills[1]?.map((c) => c.charged_on)).toEqual(["2026-12-14"]);
    expect(bills.flat().reduce((s, c) => s + c.amount, 0)).toBe(100);
    expect(bills.flat().reduce((s, c) => s + c.gst_amount, 0)).toBe(5);
    expect(bills.flat().reduce((s, c) => s + (c.discount_amount ?? 0), 0)).toBe(10);
  });

  it("still rejects a genuinely missing night, using the same strict tolerance", () => {
    const current = [charge("night1", 3649), charge("night2", 3649)];
    expect(splitCoverageError(current, [[current[0]!]])).toContain("original bill is ₹7298.00");
    expect(splitCoverageError(current, [[charge("wrong", 7296.99)]])).not.toBeNull();
    expect(splitCoverageError(current, [[charge("within-existing-tolerance", 7297)]])).toBeNull();
  });
});
