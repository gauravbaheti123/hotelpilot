import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { fetchBookingPage } from "@/lib/bookingList";
import { ListPagination } from "@/components/ListPagination";
import { LIST_PAGE_SIZE } from "@/lib/listPage";
import { AppShell } from "@/components/AppShell";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentProperty } from "@/hooks/use-property";
import { EmptyPropertyState } from "@/components/EmptyPropertyState";
import { BOOKING_STATUS_LABEL, BOOKING_STATUS_TONE } from "@/lib/front-desk";
import { PlusCircle, FileText } from "lucide-react";

import { RequirePermission } from "@/components/RequirePermission";
import { useRegisterRefresh } from "@/components/PullToRefresh";
import { istDateISO } from "@/lib/date";
import { toastError } from "@/lib/errorMessage";
export const Route = createFileRoute("/_authenticated/front-desk/bookings")({
  head: () => ({ meta: [{ title: "Bookings — HotelPilot" }, { name: "description", content: "Search and browse all hotel bookings." }, { property: "og:title", content: "Bookings — HotelPilot" }, { property: "og:description", content: "Search and browse all hotel bookings." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  validateSearch: (s: Record<string, unknown>): { q?: string; status?: string; page?: number } => ({
    q: typeof s["q"] === "string" ? s["q"] : "", status: typeof s["status"] === "string" ? s["status"] : "all",
    page: Number.isFinite(Number(s["page"])) ? Math.max(1, Math.floor(Number(s["page"]))) : 1,
  }),
  component: () => (<RequirePermission module="bookings"><BookingsPage /></RequirePermission>),
});

interface BookingRow {
  id: string;
  booking_number: string;
  status: string;
  check_in: string;
  check_out: string;
  adults: number;
  children: number;
  total_amount: number;
  balance_amount: number;
  guests: { name: string; mobile: string | null } | null;
}

function BookingsPage() {
  const { current, loading: propLoading } = useCurrentProperty();
  const [rows, setRows] = useState<BookingRow[]>([]);
  const [loading, setLoading] = useState(true);
  const state = Route.useSearch();
  const navigate = Route.useNavigate();
  const page = state.page ?? 1;
  const status = ["reserved","checked_in","checked_out","cancelled","no_show"].includes(state.status ?? "") ? state.status! : "all";
  const debouncedSearch = state.q ?? "";
  const [search, setSearch] = useState(debouncedSearch);
  const [total, setTotal] = useState(0);
  const [totals, setTotals] = useState({ billed: 0, paid: 0, balance: 0 });
  const [failed, setFailed] = useState(false);
  const version = useRef(0);
  const setStatus = (value: string) => { void navigate({ search: (prev) => ({ ...prev, status: value, page: 1 }) }); };
  useEffect(() => { setSearch(state.q ?? ""); }, [state.q]);
  useEffect(() => {
    if (search === debouncedSearch) return;
    const timer = setTimeout(() => { void navigate({ search: (prev) => ({ ...prev, q: search.trim(), page: 1 }) }); },350);
    return () => clearTimeout(timer);
  }, [search, debouncedSearch, navigate]);
  async function load() {
    const request = ++version.current;
    if (!current) return;
    setLoading(true); setFailed(false); setRows([]);
    try {
      const result = await fetchBookingPage<BookingRow>(current.id,false,debouncedSearch,status,page);
      if (request !== version.current) return;
      const last = Math.max(1,Math.ceil(result.total / LIST_PAGE_SIZE));
      if (page > last) { void navigate({ search: (prev) => ({ ...prev, page: last }) }); return; }
      setRows(result.rows); setTotal(result.total); setTotals(result.totals);
    } catch (error) { if (request === version.current) { setFailed(true); setTotal(0); setTotals({ billed: 0, paid: 0, balance: 0 }); toastError(error); } }
    finally { if (request === version.current) setLoading(false); }
  }
  useEffect(() => { void load(); return () => { version.current++; }; }, [current?.id,status,debouncedSearch,page]);

  // Pull-to-refresh (native shell only).
  useRegisterRefresh(load);

  if (propLoading) return <AppShell title="Bookings"><p className="text-sm text-muted-foreground">Loading…</p></AppShell>;
  if (!current) return <AppShell title="Bookings"><EmptyPropertyState /></AppShell>;

  return (
    <AppShell title="Bookings">
      <div className="max-w-7xl space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <Input
            placeholder="Search by booking #, guest, mobile, company, GSTIN…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="max-w-sm"
          />
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger className="w-full sm:w-[180px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              <SelectItem value="reserved">Reserved</SelectItem>
              <SelectItem value="checked_in">Checked-in</SelectItem>
              <SelectItem value="checked_out">Checked-out</SelectItem>
              <SelectItem value="cancelled">Cancelled</SelectItem>
              <SelectItem value="no_show">No-show</SelectItem>
            </SelectContent>
          </Select>
          <div className="flex-1" />
          <Button asChild>
            <Link to="/front-desk/new" search={{ roomId: undefined, categoryId: undefined, eventId: undefined, blockId: undefined, eventName: undefined, checkIn: undefined, checkOut: undefined }}><PlusCircle className="h-4 w-4 mr-1" /> New booking</Link>
          </Button>
        </div>

        <div className="flex flex-wrap gap-4 text-sm" aria-label="Full filtered booking totals"><span>Total ₹{Number(totals.billed).toLocaleString("en-IN")}</span><span>Advance ₹{Number(totals.paid).toLocaleString("en-IN")}</span><span>Balance ₹{Number(totals.balance).toLocaleString("en-IN")}</span></div>
        <Card>
          <CardContent className="pt-6">
            {loading ? (
              <p className="text-sm text-muted-foreground">Loading…</p>
            ) : failed ? (<p role="alert">Unable to load bookings. <Button onClick={load} variant="outline">Retry</Button></p>) : rows.length === 0 ? (
              <p className="text-sm text-muted-foreground">No bookings.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Booking #</TableHead>
                    <TableHead>Guest</TableHead>
                    <TableHead>Stay</TableHead>
                    <TableHead>Pax</TableHead>
                    <TableHead>Total</TableHead>
                    <TableHead>Balance</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((r) => (
                    <TableRow key={r.id} className="cursor-pointer">
                      <TableCell className="font-medium">
                        <Link to="/front-desk/booking/$id" params={{ id: r.id }} className="text-primary hover:underline">
                          {r.booking_number}
                        </Link>
                      </TableCell>
                      <TableCell>
                        <div>{r.guests?.name ?? "—"}</div>
                        <div className="text-xs text-muted-foreground">{r.guests?.mobile ?? ""}</div>
                      </TableCell>
                      <TableCell className="text-xs">
                        {r.check_in} → {r.check_out}
                      </TableCell>
                      <TableCell className="text-xs">
                        {r.adults}A {r.children > 0 ? `${r.children}C` : ""}
                      </TableCell>
                      <TableCell>₹{Number(r.total_amount).toLocaleString("en-IN")}</TableCell>
                      <TableCell className={r.balance_amount > 0 ? "text-amber-700 dark:text-amber-300 font-medium" : ""}>
                        ₹{Number(r.balance_amount).toLocaleString("en-IN")}
                      </TableCell>
                      <TableCell>
                        {r.status === "checked_in" && r.check_out < istDateISO(new Date()) ? (
                          <Badge className="bg-[#b45309] text-white border-transparent font-bold">OVERDUE</Badge>
                        ) : (
                          <Badge variant="outline" className={BOOKING_STATUS_TONE[r.status]}>
                            {BOOKING_STATUS_LABEL[r.status] ?? r.status}
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <Link to="/bookings/$bookingId/grc" params={{ bookingId: r.id }}>
                          <Button size="sm" variant="ghost" title="Guest Registration Card">
                            <FileText className="h-4 w-4" />
                          </Button>
                        </Link>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
        <ListPagination page={page} total={total} loading={loading} noun="bookings" onPageChange={(value) => { void navigate({ search: (prev) => ({ ...prev,page: value }) }); }} />
      </div>
    </AppShell>
  );
}
