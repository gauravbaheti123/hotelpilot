import { describe, expect, it } from "vitest";
import { listSearchOr, listSearchPattern, readListPage } from "@/lib/listPage";
describe("50-row server pages", () => {
  it("requests only page two's rows and preserves the full matching count", async () => {
    const calls: number[][] = [];
    const result = await readListPage<number>(2, async (from, to) => {
      calls.push([from, to]);
      return { data: Array.from({ length: 50 }, (_, i) => from + i), count: 1842, error: null };
    });
    expect(calls).toEqual([[50, 99]]);
    expect(result.rows).toHaveLength(50);
    expect(result.total).toBe(1842);
  });
  it("continues below the API cap until 50 rows have been received", async () => {
    const calls: number[][] = [];
    const result = await readListPage<number>(1, async (from, to) => {
      calls.push([from, to]);
      return { data: Array.from({ length: Math.min(20, to - from + 1) }, (_, i) => from + i), count: 90, error: null };
    });
    expect(calls).toEqual([[0, 49], [20, 49], [40, 49]]);
    expect(new Set(result.rows).size).toBe(50);
  });
  it("stops at the exact count on a final partial page", async () => {
    const result = await readListPage<number>(2, async () => ({ data: [50, 51], count: 52, error: null }));
    expect(result).toEqual({ rows: [50, 51], total: 52 });
  });
  it("reports read errors rather than offering incomplete records", async () => {
    await expect(readListPage(1, async () => ({ data: null, count: null, error: new Error("denied") }))).rejects.toThrow("denied");
  });
  it("quotes typed punctuation and escapes wildcards for full-table text search", () => {
    expect(listSearchPattern("  A_%  ")).toBe("%A\\_\\%%");
    expect(listSearchOr(["name", "mobile"], "Smith, (A)" )).toBe('name.ilike."%Smith, (A)%",mobile.ilike."%Smith, (A)%"');
  });
});
