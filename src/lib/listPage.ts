/** Numbered lists must fill a screen even when the Data API cap is below 50. */
export const LIST_PAGE_SIZE = 50;
export interface PageResult<T> { rows: T[]; total: number }
export async function readListPage<T>(
  page: number,
  query: (from: number, to: number) => PromiseLike<{ data: T[] | null; count: number | null; error: unknown }>,
): Promise<PageResult<T>> {
  const start = (Math.max(1, Math.floor(page)) - 1) * LIST_PAGE_SIZE;
  const rows: T[] = [];
  let total = 0;
  while (rows.length < LIST_PAGE_SIZE) {
    const result = await query(start + rows.length, start + LIST_PAGE_SIZE - 1);
    if (result.error) throw result.error;
    if (result.count === null) throw new Error("The list count was not returned. Please retry.");
    total = result.count;
    const batch = result.data ?? [];
    rows.push(...batch);
    if (!batch.length || start + rows.length >= total) break;
  }
  return { rows, total };
}
/** Escape both PostgREST grammar and SQL wildcard characters in typed text. */
export function listSearchPattern(text: string): string {
  return `%${text.trim().replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_")}%`;
}
export function listSearchOr(columns: string[], text: string): string {
  const pattern = listSearchPattern(text).replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  return columns.map((column) => `${column}.ilike."${pattern}"`).join(",");
}
