import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState, useRef } from "react";
import { AppShell } from "@/components/AppShell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Download, Filter, Printer, RotateCcw } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { useCurrentProperty } from "@/hooks/use-property";
import { EmptyPropertyState } from "@/components/EmptyPropertyState";

import { readListPage, listSearchOr } from "@/lib/listPage";
import { toastError } from "@/lib/errorMessage";
import { RequirePermission } from "@/components/RequirePermission";
import { istDateTime, istDaysAgo, istToday } from "@/lib/date";
import { reportQueryError } from "@/lib/queryError";
import { useReportBrand } from "@/hooks/use-report-brand";
import {
  exportExcelSections, exportSectionsPdf, fmtDateTime,
  type ExportSection, type ReportColumn,
} from "@/lib/reportExports";
export const Route = createFileRoute("/_authenticated/reports/activity")({
  head: () => ({ meta: [{ title: "Activity Log — HotelPilot" }, { name: "description", content: "Search HotelPilot activity records." }, { property: "og:title", content: "Activity Log — HotelPilot" }, { property: "og:description", content: "Search activity records." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  validateSearch: (search: Record<string, unknown>): { from?: string; to?: string; staff?: string; module?: string; action?: string; q?: string; page?: number } => ({
    from: typeof search["from"] === "string" ? search["from"] : undefined,
    to: typeof search["to"] === "string" ? search["to"] : undefined,
    staff: typeof search["staff"] === "string" ? search["staff"] : undefined,
    module: typeof search["module"] === "string" ? search["module"] : undefined,
    action: typeof search["action"] === "string" ? search["action"] : undefined,
    q: typeof search["q"] === "string" ? search["q"] : undefined,
    page: Number.isFinite(Number(search["page"])) ? Math.max(1, Math.floor(Number(search["page"]))) : undefined,
  }),
  component: () => (<RequirePermission module="reports"><ActivityLogPage /></RequirePermission>),
});

interface ActivityRow {
  id: string;
  created_at: string;
  user_id: string | null;
  user_name: string | null;
  action_type: string;
  module: string;
  reference_id: string | null;
  reference_label: string | null;
  details: Record<string, unknown> | null;
}

interface StaffOption { user_id: string; name: string }

interface ExportRow {
  created_at: string; user_name: string; action_type: string;
  module: string; reference_label: string; extra: string;
}

const ACTIVITY_COLUMNS: ReportColumn<ExportRow>[] = [
  { key: "at", header: "Date-Time", get: (r) => fmtDateTime(r.created_at), type: "date", sortValue: (r) => r.created_at },
  { key: "staff", header: "Staff", get: (r) => r.user_name, type: "enum" },
  { key: "action", header: "Action", get: (r) => r.action_type, type: "enum" },
  { key: "module", header: "Module", get: (r) => r.module, type: "enum" },
  { key: "ref", header: "Details", get: (r) => r.reference_label },
  { key: "extra", header: "Extra", get: (r) => r.extra },
];

const PAGE_SIZE = 50;
const ALL = "__all__";

function ActivityLogPage() {
  const { current, loading: propLoading } = useCurrentProperty();
  const brand = useReportBrand(current?.id ?? null);

  const today = istToday();
  const monthAgo = istDaysAgo(30);

  const params = Route.useSearch();
  const navigate = Route.useNavigate();
  const from = params.from ?? monthAgo, to = params.to ?? today;
  const staff = params.staff ?? ALL, module = params.module ?? ALL, action = params.action ?? ALL;
  const page = (params.page ?? 1) - 1;
  const setFrom = (value: string) => { void navigate({ search: (prev) => ({ ...prev, from: value, page: 1 }) }); };
  const setTo = (value: string) => { void navigate({ search: (prev) => ({ ...prev, to: value, page: 1 }) }); };
  const setStaff = (value: string) => { void navigate({ search: (prev) => ({ ...prev, staff: value, page: 1 }) }); };
  const setModule = (value: string) => { void navigate({ search: (prev) => ({ ...prev, module: value, page: 1 }) }); };
  const setAction = (value: string) => { void navigate({ search: (prev) => ({ ...prev, action: value, page: 1 }) }); };
  const setPage = (next: number | ((page: number) => number)) => { void navigate({ search: (prev) => ({ ...prev, page: (typeof next === "function" ? next(page) : next) + 1 }) }); };
  const [rows, setRows] = useState<ActivityRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [totalCount, setTotalCount] = useState(0);
  const [staffOpts, setStaffOpts] = useState<StaffOption[]>([]);
  const queryText = params.q ?? "";
  const [search, setSearch] = useState(queryText);
  const requestVersion = useRef(0);
  useEffect(() => { setSearch(queryText); }, [queryText]);
  useEffect(() => {
    if (search.trim() === queryText) return;
    const timer = setTimeout(() => { void navigate({ search: (prev) => ({ ...prev, q: search.trim(), page: 1 }), replace: true }); }, 300);
    return () => clearTimeout(timer);
  }, [search, queryText, navigate]);

  const load = useCallback(async () => {
    if (!current) return;
    const version = ++requestVersion.current;
    setLoading(true);
    try {
      const result = await readListPage<ActivityRow>(page + 1, (fromRow, toRow) => {
        const select: string = "id,created_at,user_id,user_name,action_type,module,reference_id,reference_label,details";
        let q = supabase.from("activity_log").select(select, { count: "exact" })
          .eq("property_id", current.id).gte("created_at", `${from}T00:00:00`).lte("created_at", `${to}T23:59:59.999`);
        if (staff !== ALL) q = q.eq("user_id", staff);
        if (module !== ALL) q = q.eq("module", module);
        if (action !== ALL) q = q.eq("action_type", action);
        if (queryText) q = q.or(listSearchOr(["user_name", "action_type", "module", "reference_label"], queryText));
        return q.order("created_at", { ascending: false }).order("id", { ascending: false }).range(fromRow, toRow).returns<ActivityRow[]>();
      });
      if (version !== requestVersion.current) return;
      setRows(result.rows);
      setTotalCount(result.total);
    } catch (error) {
      if (version !== requestVersion.current) return;
      setRows([]); setTotalCount(0);
      toastError(error, "Could not load activity records");
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }, [current, from, to, staff, module, action, page, queryText]);

  useEffect(() => { void load(); return () => { requestVersion.current++; }; }, [load]);

  // Build the staff dropdown from distinct user_ids on activity_log for this property.
  useEffect(() => {
    if (!current) return;
    (async () => {
      const { data, error: __qe1 } = await supabase
        .from("activity_log" as any)
        .select("user_id,user_name")
        .eq("property_id", current.id)
        .order("user_name", { ascending: true })
        .limit(1000);
      if (__qe1) reportQueryError("activity log", __qe1);
      const seen = new Map<string, string>();
      ((data ?? []) as unknown as Array<{ user_id: string | null; user_name: string | null }>).forEach((r) => {
        if (r.user_id && !seen.has(r.user_id)) {
          seen.set(r.user_id, r.user_name ?? "Unknown");
        }
      });
      setStaffOpts(Array.from(seen.entries()).map(([user_id, name]) => ({ user_id, name })));
    })();
  }, [current]);

  const modules = useMemo(
    () => ["Front Desk", "Billing", "Food", "Rooms", "Housekeeping", "Inventory"],
    [],
  );
  const actions = useMemo(
    () => [
      "BOOKING_CREATED", "BOOKING_MODIFIED", "CHECKIN", "CHECKOUT",
      "BILL_CREATED", "PAYMENT_RECEIVED", "KOT_CREATED", "ROOM_STATUS_CHANGED",
    ],
    [],
  );

  function clearFilters() {
    setSearch("");
    void navigate({ search: {} });
  }

  /** Full filtered result set (not just the current page) for exports. */
  const fetchAllRows = useCallback(async (): Promise<ExportRow[]> => {
    if (!current) return [];
    const data: Array<{ created_at: string; user_name: string | null; action_type: string; module: string; reference_label: string | null; details: unknown }> = [];
    for (let offset = 0; ; ) {
      const select: string = "created_at,user_name,action_type,module,reference_label,details";
      let q = supabase.from("activity_log").select(select, { count: "exact" }).eq("property_id", current.id)
        .gte("created_at", `${from}T00:00:00`).lte("created_at", `${to}T23:59:59.999`);
      if (staff !== ALL) q = q.eq("user_id", staff);
      if (module !== ALL) q = q.eq("module", module);
      if (action !== ALL) q = q.eq("action_type", action);
      if (queryText) q = q.or(listSearchOr(["user_name", "action_type", "module", "reference_label"], queryText));
      const result = await q.order("created_at", { ascending: false }).order("id", { ascending: false })
        .range(offset, offset + 999).returns<typeof data>();
      if (result.error) throw result.error;
      if (result.count === null) throw new Error("Could not count activity records for export");
      const batch = result.data ?? [];
      data.push(...batch); offset += batch.length;
      if (!batch.length || offset >= result.count) break;
    }
    return ((data ?? []) as unknown as Array<{
      created_at: string; user_name: string | null; action_type: string;
      module: string; reference_label: string | null; details: unknown;
    }>).map((r) => ({
      created_at: r.created_at,
      user_name: r.user_name ?? "",
      action_type: r.action_type,
      module: r.module,
      reference_label: r.reference_label ?? "",
      extra: r.details ? JSON.stringify(r.details) : "",
    }));
  }, [current, from, to, staff, module, action, queryText]);

  const exportMeta = { reportName: "Activity Log", propertyName: current?.name ?? "", from, to };

  function buildSections(exportRows: ExportRow[]): ExportSection[] {
    const byAction = new Map<string, number>();
    for (const r of exportRows) byAction.set(r.action_type, (byAction.get(r.action_type) ?? 0) + 1);
    return [{
      title: "Activity Log",
      columns: ACTIVITY_COLUMNS as ReportColumn<any>[],
      rows: exportRows,
      emptyText: "No activity in this range",
      summary: [
        ["Total entries", exportRows.length],
        ...Array.from(byAction.entries()).sort((a, b) => b[1] - a[1]).map(([a, n]) => [`  ${a}`, n] as [string, number]),
      ] as Array<[string, string | number]>,
    }];
  }

  async function exportXlsx() {
    try {
      const all = await fetchAllRows();
      await exportExcelSections(buildSections(all), exportMeta);
    } catch (error) { toastError(error, "Could not export activity records"); }
  }

  async function exportPdfDoc() {
    try {
      const all = await fetchAllRows();
      exportSectionsPdf(buildSections(all), exportMeta, brand);
    } catch (error) { toastError(error, "Could not export activity records"); }
  }

  if (propLoading) return <AppShell title="Activity Log"><p className="text-sm text-muted-foreground">Loading…</p></AppShell>;
  if (!current) return <AppShell title="Activity Log"><EmptyPropertyState /></AppShell>;

  const pages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

  return (
    <AppShell title="Activity Log">
      <div className="space-y-4">
        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-base">Filters</CardTitle></CardHeader>
          <CardContent>
            <Input aria-label="Search activity records" placeholder="Search staff / action / module / reference…"
              value={search} onChange={(e) => setSearch(e.target.value)} className="mb-3 max-w-lg" />
            <div className="grid gap-3 md:grid-cols-6 items-end">
              <Field label="From"><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
              <Field label="To"><Input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
              <Field label="Staff">
                <Select value={staff} onValueChange={setStaff}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL}>All staff</SelectItem>
                    {staffOpts.map((s) => <SelectItem key={s.user_id} value={s.user_id}>{s.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Module">
                <Select value={module} onValueChange={setModule}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL}>All modules</SelectItem>
                    {modules.map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Action">
                <Select value={action} onValueChange={setAction}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL}>All actions</SelectItem>
                    {actions.map((a) => <SelectItem key={a} value={a}>{a}</SelectItem>)}
                  </SelectContent>
                </Select>
              </Field>
              <div className="flex gap-2">
                <Button size="sm" onClick={() => { if (page !== 0) setPage(0); else void load(); }}>
                  <Filter className="h-4 w-4 mr-1" /> Apply
                </Button>
                <Button size="sm" variant="outline" onClick={clearFilters}>
                  <RotateCcw className="h-4 w-4 mr-1" /> Clear
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <CardTitle className="text-base">Results ({totalCount.toLocaleString()})</CardTitle>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={exportXlsx}>
                <Download className="h-4 w-4 mr-1" /> Export Excel
              </Button>
              <Button size="sm" variant="outline" onClick={exportPdfDoc}>
                <Printer className="h-4 w-4 mr-1" /> Export PDF
              </Button>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/40 text-xs uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="text-left p-3">Date-Time</th>
                    <th className="text-left p-3">Staff</th>
                    <th className="text-left p-3">Action</th>
                    <th className="text-left p-3">Module</th>
                    <th className="text-left p-3">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {loading && (
                    <tr><td colSpan={5} className="p-6 text-center text-muted-foreground">Loading…</td></tr>
                  )}
                  {!loading && rows.length === 0 && (
                    <tr><td colSpan={5} className="p-6 text-center text-muted-foreground">No activity in this range.</td></tr>
                  )}
                  {!loading && rows.map((r) => (
                    <tr key={r.id} className="hover:bg-accent/30">
                      <td className="p-3 whitespace-nowrap text-xs text-muted-foreground">
                        {istDateTime(r.created_at)}
                      </td>
                      <td className="p-3">{r.user_name ?? "—"}</td>
                      <td className="p-3"><Badge variant="outline" className="text-[10px]">{r.action_type}</Badge></td>
                      <td className="p-3 text-xs">{r.module}</td>
                      <td className="p-3 text-xs">{r.reference_label ?? ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {totalCount > PAGE_SIZE && (
              <div className="flex flex-wrap items-center justify-between gap-2 p-3 border-t text-xs">
                <div className="text-muted-foreground">
                  Page {page + 1} of {pages}
                </div>
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" disabled={loading || search.trim() !== queryText || page === 0} onClick={() => setPage((p) => Math.max(0, p - 1))}>Previous</Button>
                  <Button size="sm" variant="outline" disabled={loading || search.trim() !== queryText || page + 1 >= pages} onClick={() => setPage((p) => p + 1)}>Next</Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><Label className="mb-1 block text-xs">{label}</Label>{children}</div>;
}