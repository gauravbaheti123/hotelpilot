import { Button } from "@/components/ui/button";
import { LIST_PAGE_SIZE } from "@/lib/listPage";
export function ListPagination({ page, total, loading = false, noun = "records", onPageChange }: {
  page: number; total: number; loading?: boolean; noun?: string; onPageChange: (page: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / LIST_PAGE_SIZE));
  return <nav aria-label={`${noun} pagination`} className="flex flex-wrap items-center justify-between gap-3 py-3">
    <span className="text-sm text-muted-foreground" aria-live="polite">Page {page} of {pages} · {total.toLocaleString("en-IN")} {noun}</span>
    <div className="flex gap-2">
      <Button variant="outline" size="sm" disabled={loading || page <= 1} onClick={() => onPageChange(page - 1)}>Previous</Button>
      <Button variant="outline" size="sm" disabled={loading || page >= pages} onClick={() => onPageChange(page + 1)}>Next</Button>
    </div>
  </nav>;
}
