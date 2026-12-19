import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { fetchInvoicePage, collectInvoicePages } from "@/lib/invoiceList";
import { ListPagination } from "@/components/ListPagination";
import { LIST_PAGE_SIZE, readListPage } from "@/lib/listPage";
import { useCurrentProperty } from "@/hooks/use-property";
import { EmptyPropertyState } from "@/components/EmptyPropertyState";
import { FOLIO_STATUS_TONE, inr } from "@/lib/billing";
import { billNo, segmentBillNo } from "@/lib/billNumber";
import { useAuth } from "@/hooks/use-auth";
import { usePermissions } from "@/hooks/use-permissions";
import { logActivity, userDisplayName } from "@/lib/activityLog";
import { toast } from "sonner";
import { toastWithUndo } from "@/lib/undoToast";
import { Pencil, Trash2, FileSpreadsheet, Hash, AlertTriangle, Wallet, Eye } from "lucide-react";
import { ChangePaymentModeDialog, type ChangePaymentModeFolio } from "@/components/ChangePaymentModeDialog";
import { Printer } from "lucide-react";
import { printSegmentBill } from "@/components/PunchChargeDialog";
import {
  SegmentBillEditDialog, SegmentBillDeleteDialog, type SegmentBillTarget,
} from "@/components/SegmentBillActionsDialog";

import { RequirePermission } from "@/components/RequirePermission";
import { useRegisterRefresh } from "@/components/PullToRefresh";
import { istToday } from "@/lib/date";
import { invoiceDateLabel } from "@/lib/invoiceDate";
import { reportQueryError } from "@/lib/queryError";
import { toastError } from "@/lib/errorMessage";

interface Row {
  id: string; invoice_number: string | null; gst_mode: string; status: string;
  total_amount: number; paid_amount: number; balance_amount: number;
  created_at: string;
  settled_at?: string | null;
  updated_at?: string | null;
  booking_id: string;
  is_deleted?: boolean;
  deleted_at?: string | null;
  deleted_by?: string | null;
  bookings: {
    booking_number: string;
    guests: { name: string } | null;
    booking_rooms?: Array<{ rooms: { room_number: string } | null; actual_check_out?: string | null }> | null;
  } | null;
}

export interface InvoiceListPanelProps {
  /** Preselected segment tab (lodge / food / laundry). */
  seg?: "lodge" | "food" | "laundry";
  /** Prefilled search term (e.g. a bill number deep-link). */
  bill?: string;
  /**
   * Opt into native pull-to-refresh. Only the standalone /billing/invoices
   * route sets this; the Dashboard embed leaves the gesture to the
   * Dashboard's own reload.
   */
  pullToRefresh?: boolean;
  page?: number;
  status?: string;
  from?: string;
  to?: string;
  paymentMode?: string;
  audit?: boolean;
  onListChange?: (changes: { seg?: "lodge" | "food" | "laundry"; bill?: string; page?: number; status?: string; from?: string; to?: string; paymentMode?: string; audit?: boolean }) => void;
}

export function InvoiceListPanel({ seg: segParam, bill: billParam, pullToRefresh, page: pageParam, status: statusParam, from: fromParam, to: toParam, paymentMode: paymentModeParam, audit: auditParam, onListChange }: InvoiceListPanelProps) {
  // Room number(s) for a folio's booking — comma-joined, "—" when unassigned.
  const roomLabel = (r: Row) => {
    const nums = (r.bookings?.booking_rooms ?? [])
      .map((br) => br.rooms?.room_number)
      .filter(Boolean) as string[];
    return nums.length ? Array.from(new Set(nums)).join(", ") : "—";
  };
  const { currentId: propertyId, current: currentProperty } = useCurrentProperty();
  const { user } = useAuth();
  const { can } = usePermissions();
  const navigate = useNavigate();
  const canEdit = can("invoices", "edit");
  const canDelete = can("invoices", "delete");
  // Payment-mode edits are governed by their own dynamic permission key
  // (payments/edit_mode), granted to every role by default.
  const canEditPaymentMode = can("payments", "edit_mode");
  // Phase 73 — all invoice edit/delete/renumber/segment-bill actions are now
  // driven by the dynamic role_permissions grid (Settings > Roles), not by
  // hardcoded role names. Renumbering and audit-trail viewing follow "edit".
  const canRenumber = canEdit;
  const canViewAudit = canEdit || canDelete;

  const [rows, setRows] = useState<Row[]>([]);
  const [q, setQ] = useState("");
  const [localSegment, setSegTab] = useState<"lodge" | "food" | "laundry">("lodge");
  const segTab = segParam ?? localSegment;
  const [segRows, setSegRows] = useState<Array<{
    id: string; bill_number: string; segment: string; status: string;
    total_amount: number; paid_amount: number;
    is_walkin: boolean; guest_name: string | null; room_id: string | null;
    folio_id: string | null; booking_id: string | null;
    created_at: string;
    settled_at?: string | null;
    updated_at?: string | null;
    is_complimentary?: boolean | null;
    complimentary_reason?: string | null;
  }>>([]);
  const [localAudit, setLocalAudit] = useState(false);
  const audit = auditParam ?? localAudit;
  const [localPage, setLocalPage] = useState(1);
  const page = pageParam ?? localPage;
  const [total, setTotal] = useState(0);
  const [totals, setTotals] = useState({ billed: 0, paid: 0, balance: 0 });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [localQuery, setLocalQuery] = useState(billParam ?? "");
  const query = billParam ?? localQuery;
  const requestVersion = useRef(0);
  const setPage = (value: number) => { if (onListChange) onListChange({ page: value }); else setLocalPage(value); };
  const setAudit = (value: boolean) => { if (onListChange) onListChange({ audit: value, page: 1 }); else { setLocalAudit(value); setLocalPage(1); } };
  const filters = { propertyId: propertyId ?? "", segment: segTab, q: query, status: statusParam, from: fromParam, to: toParam, paymentMode: paymentModeParam, audit: audit && canViewAudit };
  useEffect(() => { setQ(billParam ?? ""); }, [billParam]);
  useEffect(() => {
    if (q === query) return;
    const timer = setTimeout(() => {
      if (onListChange) onListChange({ bill: q.trim(), page: 1 });
      else { setLocalQuery(q.trim()); setLocalPage(1); }
    }, 350);
    return () => clearTimeout(timer);
  }, [q, query, onListChange]);
  const [delTarget, setDelTarget] = useState<Row | null>(null);
  const [delReason, setDelReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [segRefresh, setSegRefresh] = useState(0);
  // Hard-delete of a voided bill (owner-only, password re-entry)
  const [hardDelTarget, setHardDelTarget] = useState<Row | null>(null);
  const [hardDelStep, setHardDelStep] = useState<1 | 2>(1);
  const [hardDelPwd, setHardDelPwd] = useState("");
  const [hardDelReason, setHardDelReason] = useState("");
  // Edit bill number (owner-only)
  const [numTarget, setNumTarget] = useState<Row | null>(null);
  const [numNew, setNumNew] = useState("");
  const [numReason, setNumReason] = useState("");
  // Change Payment Mode dialog (list-view quick action)
  const [payModeTarget, setPayModeTarget] = useState<ChangePaymentModeFolio | null>(null);
  // Phase 62 — owner Edit / Delete on Food & Laundry bills
  const [segEditTarget, setSegEditTarget] = useState<SegmentBillTarget | null>(null);
  const [segDelTarget, setSegDelTarget] = useState<SegmentBillTarget | null>(null);
  // Read-only "View bill" dialog (Food/Laundry rows)
  const [viewBill, setViewBill] = useState<{
    id: string; bill_number: string; segment: string; status: string;
    total_amount: number; paid_amount: number;
    is_walkin: boolean; guest_name: string | null; room_id: string | null;
    booking_id: string | null; created_at: string; settled_at?: string | null;
    is_complimentary?: boolean | null; complimentary_reason?: string | null;
  } | null>(null);
  const [viewItems, setViewItems] = useState<Array<{
    description: string; qty: number; rate: number; amount: number;
    gst_rate: number; gst_amount: number;
  }>>([]);
  const [viewRoom, setViewRoom] = useState<string | null>(null);
  const [viewLoading, setViewLoading] = useState(false);

  async function openViewBill(r: (typeof segRows)[number]) {
    setViewBill(r);
    setViewItems([]);
    setViewRoom(null);
    setViewLoading(true);
    try {
      const [{ data: items, error: e1 }, { data: room, error: e2 }] = await Promise.all([
        supabase.from("segment_bill_items" as any)
          .select("description,qty,rate,amount,gst_rate,gst_amount")
          .eq("segment_bill_id", r.id),
        r.room_id
          ? supabase.from("rooms").select("room_number").eq("id", r.room_id).maybeSingle()
          : Promise.resolve({ data: null as any, error: null }),
      ]);
      if (e1) { reportQueryError("bill items", e1); }
      if (e2) { reportQueryError("room", e2); }
      setViewItems((items ?? []) as any[]);
      setViewRoom((room as any)?.room_number ?? null);
    } finally {
      setViewLoading(false);
    }
  }
  // Audit rows for BILL_DELETED / BILL_NUMBER_EDITED
  const [auditRows, setAuditRows] = useState<Array<{
    id: string; created_at: string; user_name: string | null;
    action_type: string; reference_label: string | null;
    details: Record<string, unknown> | null;
  }>>([]);

  /** Fetch only the requested 50 rows; summaries cover every matching record. */
  const runLoad = async () => {
    const version = ++requestVersion.current;
    if (!propertyId) { setRows([]); setSegRows([]); setLoading(false); return; }
    setLoading(true); setLoadError(false); setRows([]); setSegRows([]);
    try {
      const result = await fetchInvoicePage<Row>(filters, page);
      if (version !== requestVersion.current) return;
      const lastPage = Math.max(1, Math.ceil(result.total / LIST_PAGE_SIZE));
      if (page > lastPage) { setPage(lastPage); return; }
      setTotal(Number(result.total)); setTotals(result.totals);
      if (segTab === "lodge") setRows(result.rows);
      else setSegRows(result.rows as unknown as typeof segRows);
    } catch (error) {
      if (version !== requestVersion.current) return;
      setLoadError(true); setTotal(0); setTotals({ billed: 0, paid: 0, balance: 0 });
      toastError(error, "Failed to load invoices");
    } finally { if (version === requestVersion.current) setLoading(false); }
  };
  const load = () => { void runLoad(); };
  useEffect(() => { void runLoad(); return () => { requestVersion.current++; }; }, [propertyId, segTab, query, audit, page, statusParam, fromParam, toParam, paymentModeParam, segRefresh, canViewAudit]);
  useRegisterRefresh(pullToRefresh ? runLoad : null);

  useEffect(() => {
    if (!propertyId || !audit) { setAuditRows([]); return; }
    (async () => {
      const { data, error: __qe1 } = await supabase
        .from("activity_log" as any)
        .select("id,created_at,user_name,action_type,reference_label,details")
        .eq("property_id", propertyId)
        .in("action_type", ["BILL_DELETED", "BILL_NUMBER_EDITED"])
        .order("created_at", { ascending: false })
        .limit(300);
      if (__qe1) reportQueryError("activity log", __qe1);
      setAuditRows((data ?? []) as any);
    })();
  }, [propertyId, audit, busy]);

  if (!propertyId) return <EmptyPropertyState />;

  async function confirmDelete() {
    if (!delTarget) return;
    if (!delReason.trim()) return toast.error("Reason is required to void a bill");
    setBusy(true);
    // Server-side RPC stamps voided_at/deleted_at with now() — never the client clock.
    const { error } = await supabase.rpc("void_folio_safe" as any, {
      _folio_id: delTarget.id,
      _reason: delReason.trim(),
      _user_id: user?.id ?? null,
      _force: Number(delTarget.paid_amount ?? 0) > 0,
    } as any);
    setBusy(false);
    if (error) return toastError(error);
    logActivity({
      property_id: propertyId!,
      user_id: user?.id ?? "",
      user_name: userDisplayName(user as any),
      action_type: "BILL_VOIDED",
      module: "Billing",
      reference_id: delTarget.id,
      reference_label: `${billNo(delTarget.invoice_number)} — ${delTarget.bookings?.guests?.name ?? ""}`,
      details: {
        bill_number: billNo(delTarget.invoice_number), amount: delTarget.total_amount,
        reason: delReason.trim(), paid_amount: delTarget.paid_amount ?? 0,
      },
    });
    const voidedId = delTarget.id;
    const priorStatus = delTarget.status ?? "open";
    toastWithUndo(
      `Bill ${billNo(delTarget.invoice_number)} voided`,
      async () => {
        const { error: undoErr } = await supabase.from("folios").update({
          is_deleted: false, deleted_at: null, deleted_by: null,
          status: priorStatus === "void" ? "open" : priorStatus,
          voided_at: null, void_reason: null,
        } as any).eq("id", voidedId);
        if (undoErr) throw undoErr;
        load();
      },
      { undoneMessage: "Bill restored" },
    );
    setDelTarget(null);
    setDelReason("");
    load();
  }

  async function confirmHardDelete() {
    if (!hardDelTarget || !user?.email) return;
    setBusy(true);
    try {
      // 1. Check date lock via RPC (uses folio created date)
      const chargedOn = hardDelTarget.created_at.slice(0, 10);
      const { data: locked, error: __qe2 } = await supabase.rpc("is_day_locked" as any, {
        _property_id: propertyId, _d: chargedOn,
      } as any);
      if (__qe2) reportQueryError("is day locked", __qe2);
      if (locked === true) {
        setBusy(false);
        return toast.error("Cannot delete — this date has been locked by night audit.");
      }
      // 2. Verify password
      const { error: pErr } = await supabase.auth.signInWithPassword({
        email: user.email, password: hardDelPwd,
      });
      if (pErr) { setBusy(false); return toast.error("Password incorrect"); }
      // 3. Snapshot bill (charges + payments + folio row)
      const { data: folioRow, error: __qe3 } = await supabase.from("folios").select("*").eq("id", hardDelTarget.id).maybeSingle();
      if (__qe3) reportQueryError("folios", __qe3);
      const { data: charges, error: __qe4 } = await supabase.from("folio_charges").select("*").eq("folio_id", hardDelTarget.id);
      if (__qe4) reportQueryError("folio charges", __qe4);
      const { data: payments, error: __qe5 } = await supabase.from("payments").select("*").eq("folio_id", hardDelTarget.id);
      if (__qe5) reportQueryError("payments", __qe5);
      // 4. Log to activity_log
      await logActivity({
        property_id: propertyId!,
        user_id: user.id,
        user_name: userDisplayName(user as any),
        action_type: "BILL_DELETED",
        module: "Billing",
        reference_id: hardDelTarget.id,
        reference_label: `${billNo(hardDelTarget.invoice_number)} — ${hardDelTarget.bookings?.guests?.name ?? ""}`,
        details: {
          bill_number: billNo(hardDelTarget.invoice_number),
          amount: hardDelTarget.total_amount,
          reason: hardDelReason || null,
          original_void_reason: (folioRow as any)?.void_reason ?? null,
          folio: folioRow ?? null,
          charges: charges ?? [],
          payments: payments ?? [],
          guest: hardDelTarget.bookings?.guests?.name ?? null,
          booking_number: hardDelTarget.bookings?.booking_number ?? null,
        },
      });
      // 5. Hard delete (folio_charges & payments cascade)
      const { error: dErr } = await supabase.from("folios").delete().eq("id", hardDelTarget.id);
      if (dErr) { setBusy(false); return toastError(dErr); }
      toast.success(`Bill ${billNo(hardDelTarget.invoice_number)} permanently deleted`);
      setHardDelTarget(null); setHardDelPwd(""); setHardDelReason(""); setHardDelStep(1);
      load();
    } finally {
      setBusy(false);
    }
  }

  async function confirmEditNumber() {
    if (!numTarget || !propertyId) return;
    const trimmed = numNew.trim();
    if (!trimmed) return toast.error("Bill number is required");
    if (trimmed === numTarget.invoice_number) return toast.error("Enter a different number");
    // Same-series uniqueness (regex prefix comparison)
    const oldPrefix = (billNo(numTarget.invoice_number, "").match(/^[A-Za-z]+/) ?? [""])[0];
    const newPrefix = (trimmed.match(/^[A-Za-z]+/) ?? [""])[0];
    if (oldPrefix && newPrefix && oldPrefix !== newPrefix) {
      return toast.error(`Series mismatch — must start with "${oldPrefix}"`);
    }
    setBusy(true);
    const { data: dup, error: __qe6 } = await supabase
      .from("folios")
      .select("id")
      .eq("property_id", propertyId)
      .eq("invoice_number", trimmed)
      .eq("is_deleted" as any, false)
      .neq("status", "void")
      .neq("id", numTarget.id)
      .limit(1);
    if (__qe6) reportQueryError("folios", __qe6);
    if (dup && dup.length > 0) {
      setBusy(false);
      return toast.error(`Bill number ${trimmed} is already in use`);
    }
    const { error } = await supabase
      .from("folios")
      .update({ invoice_number: trimmed } as any)
      .eq("id", numTarget.id);
    if (error) { setBusy(false); return toastError(error); }
    await logActivity({
      property_id: propertyId,
      user_id: user?.id ?? "",
      user_name: userDisplayName(user as any),
      action_type: "BILL_NUMBER_EDITED",
      module: "Billing",
      reference_id: numTarget.id,
      reference_label: `${billNo(numTarget.invoice_number)} → ${trimmed}`,
      details: {
        old_number: billNo(numTarget.invoice_number),
        new_number: trimmed,
        reason: numReason || null,
      },
    });
    toast.success(`Renumbered ${billNo(numTarget.invoice_number)} → ${trimmed}`);
    setNumTarget(null); setNumNew(""); setNumReason("");
    setBusy(false);
    load();
  }

  async function exportAudit() {
    try {
    const allRows = await collectInvoicePages<Row>((p) => fetchInvoicePage<Row>({ ...filters, segment: "lodge" }, p));
    const allAudit = await collectInvoicePages<(typeof auditRows)[number]>(async (p) => {
      const result = await readListPage<(typeof auditRows)[number]>(p, (from, to) => supabase.from("activity_log")
        .select("id,created_at,user_name,action_type,reference_label,details", { count: "exact" })
        .eq("property_id", propertyId!).in("action_type", ["BILL_DELETED", "BILL_NUMBER_EDITED"])
        .order("created_at", { ascending: false }).order("id", { ascending: false }).range(from, to) as any);
      return { ...result, totals: { billed: 0, paid: 0, balance: 0 } };
    });
    const XLSX = await import("xlsx");
    const data = allRows.map((r) => ({
      Invoice: billNo(r.invoice_number),
      Booking: r.bookings?.booking_number ?? "",
      Guest: r.bookings?.guests?.name ?? "",
      Status: r.is_deleted ? "VOIDED" : r.status.toUpperCase(),
      Mode: r.gst_mode,
      Total: Number(r.total_amount),
      Paid: Number(r.paid_amount),
      Balance: Number(r.balance_amount),
      Created: new Date(r.created_at).toLocaleString("en-IN"),
      Voided_At: r.deleted_at ? new Date(r.deleted_at).toLocaleString("en-IN") : "",
    }));
    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Invoices");
    const auditData = allAudit.map((a) => ({
      When: new Date(a.created_at).toLocaleString("en-IN"),
      Action: a.action_type,
      By: a.user_name ?? "",
      Reference: a.reference_label ?? "",
      Old: (a.details as any)?.old_number ?? "",
      New: (a.details as any)?.new_number ?? "",
      Reason: (a.details as any)?.reason ?? "",
    }));
    const ws2 = XLSX.utils.json_to_sheet(auditData);
    XLSX.utils.book_append_sheet(wb, ws2, "Audit Trail");
    XLSX.writeFile(wb, `invoices-audit-${istToday()}.xlsx`);
    } catch (error) { toastError(error, "Invoice export failed; no incomplete file was downloaded"); }
  }

  async function printSegBill(bill: {
    id: string; bill_number: string; segment: string;
    total_amount: number; is_walkin: boolean; guest_name: string | null; room_id: string | null;
    settled_at?: string | null; created_at?: string | null;
    is_complimentary?: boolean | null; complimentary_reason?: string | null;
  }) {
    try {
      const [{ data: items, error: __qp1 }, { data: room, error: __qp2 }] = await Promise.all([
        supabase.from("segment_bill_items" as any)
          .select("description,qty,rate,amount,gst_rate,gst_amount")
          .eq("segment_bill_id", bill.id),
        bill.room_id
          ? supabase.from("rooms").select("room_number").eq("id", bill.room_id).maybeSingle()
          : Promise.resolve({ data: null as any, error: null }),
      ]);
      if (__qp1) reportQueryError("bill items", __qp1);
      if (__qp2) reportQueryError("room", __qp2);
      const rows = (items ?? []) as any[];
      const sub = rows.reduce((s, i) => s + Number(i.amount || 0), 0);
      const gst = rows.reduce((s, i) => s + Number(i.gst_amount || 0), 0);
      printSegmentBill({
        billNumber: bill.bill_number,
        segment: bill.segment as "food" | "laundry",
        propertyName: currentProperty?.name ?? "",
        propertyId: currentProperty?.id ?? null,
        guestName: bill.guest_name ?? "Walk-in Guest",
        roomNumber: (room as any)?.room_number ?? null,
        items: rows.map((i) => ({
          description: i.description, qty: Number(i.qty), rate: Number(i.rate),
          amount: Number(i.amount), gst_rate: Number(i.gst_rate),
        })),
        sub, gst, total: sub + gst,
        isWalkin: !!bill.is_walkin,
        paymentMode: null,
        complimentaryReason: bill.is_complimentary ? (bill.complimentary_reason ?? "Complimentary") : null,
        billDate: bill.settled_at ?? bill.created_at ?? null,
      });
    } catch (e: any) {
      toastError(e, "Print failed");
    }
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <div className="inline-flex rounded-md border overflow-hidden text-xs">
          {(["lodge", "food", "laundry"] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => { if (onListChange) onListChange({ seg: s, page: 1 }); else { setSegTab(s); setLocalPage(1); } }}
              className={`px-3 h-8 font-medium transition-colors ${
                segTab === s ? "bg-primary text-primary-foreground" : "bg-background hover:bg-muted"
              }`}
            >
              {s === "lodge" ? "Lodge" : s === "food" ? "Food" : "Laundry"}
            </button>
          ))}
        </div>
        <Input placeholder="Search invoice / booking / guest / mobile / company / GSTIN…" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-sm" />
        {onListChange && <>
          <select aria-label="Invoice status" value={statusParam ?? ""} onChange={(e) => onListChange({ status: e.target.value, page: 1 })} className="h-9 rounded-md border bg-background px-2 text-sm">
            <option value="">All statuses</option><option value="open">Open</option><option value="settled">Settled</option><option value="due">Due</option><option value="void">Void</option>
          </select>
          <Input type="date" aria-label="Invoices from date" value={fromParam ?? ""} onChange={(e) => onListChange({ from: e.target.value, page: 1 })} className="w-40" />
          <Input type="date" aria-label="Invoices to date" value={toParam ?? ""} onChange={(e) => onListChange({ to: e.target.value, page: 1 })} className="w-40" />
        </>}
        {canViewAudit && (
          <div className="flex gap-1 rounded-md border p-1 bg-muted/30 ml-2">
            <button onClick={() => setAudit(false)}
              className={`px-3 py-1 text-xs rounded ${!audit ? "bg-background shadow font-medium" : "text-muted-foreground"}`}>
              Show Active
            </button>
            <button onClick={() => setAudit(true)}
              className={`px-3 py-1 text-xs rounded ${audit ? "bg-background shadow font-medium" : "text-muted-foreground"}`}>
              Show Audit Trail
            </button>
          </div>
        )}
        {canViewAudit && audit && (
          <Button size="sm" variant="outline" onClick={exportAudit}>
            <FileSpreadsheet className="h-4 w-4 mr-1" /> Export (Excel)
          </Button>
        )}
      </div>
      <div className="flex flex-wrap gap-4 text-sm mb-3" aria-label="Full filtered invoice totals">
        <span>Billed {inr(totals.billed)}</span><span>Paid {inr(totals.paid)}</span><span>Balance {inr(totals.balance)}</span>
      </div>
      {loading && <p role="status" className="p-4 text-sm text-muted-foreground">Loading invoices…</p>}
      {loadError && <div role="alert" className="p-4 text-sm">Unable to load invoices. <Button variant="outline" onClick={load}>Retry</Button></div>}
      {segTab === "lodge" && (
      <Card>
        <CardContent className="p-0 divide-y">
          {!loading && !loadError && rows.length === 0 && <p className="p-4 text-sm text-muted-foreground">No invoices.</p>}
          {rows.map((r) => {
            const voided = !!r.is_deleted;
            return (
              <div key={r.id} className={`flex items-center gap-3 px-4 py-3 cursor-pointer ${voided ? "bg-rose-50/30" : "hover:bg-muted/50"}`}>
                <Link to="/billing/folio/$bookingId" params={{ bookingId: r.booking_id }} search={{ folio: r.id }} className="flex-1 min-w-0">
                  <div className="flex items-center gap-x-2 gap-y-1 flex-wrap">
                    <div className={`font-medium text-sm break-all ${voided ? "line-through text-destructive" : ""}`}>{billNo(r.invoice_number)}</div>
                    {voided ? (
                      <Badge variant="outline" className="bg-rose-100 text-rose-800 border-rose-300">VOIDED</Badge>
                    ) : r.status === "open" ? (
                      Number(r.paid_amount ?? 0) > 0 && Number(r.balance_amount ?? 0) <= 0.01 ? (
                        <Badge variant="outline" className="bg-emerald-100 text-emerald-800 border-emerald-300">ADVANCE PAID · IN HOUSE</Badge>
                      ) : (
                        <Badge variant="outline" className="bg-amber-100 text-amber-800 border-amber-300">REOPENED</Badge>
                      )
                    ) : (
                      <Badge variant="outline" className={FOLIO_STATUS_TONE[r.status]}>{r.status.toUpperCase()}</Badge>
                    )}
                    <Badge variant="outline" className="text-[10px] uppercase">{r.gst_mode}</Badge>
                  </div>
                  <div className="text-xs text-muted-foreground truncate">
                    {roomLabel(r)} · {r.bookings?.guests?.name ?? "—"}
                    {(() => {
                      const d = invoiceDateLabel(r, r.bookings);
                      return d.text && r.status !== "open"
                        ? <span className="ml-2">· {d.text}{d.note ? <span className="ml-1 text-amber-700">{d.note}</span> : null}</span>
                        : null;
                    })()}
                    {voided && r.deleted_at && (
                      <span className="ml-2 text-rose-600">Voided on {new Date(r.deleted_at).toLocaleDateString("en-IN")}</span>
                    )}
                  </div>
                </Link>
                <div className="text-right shrink-0">
                  <div className={`text-sm font-medium ${voided ? "line-through text-muted-foreground" : ""}`}>{inr(r.total_amount)}</div>
                  <div className="text-xs text-muted-foreground">Bal {inr(r.balance_amount)}</div>
                </div>
                {(canEdit || canDelete) && !voided && (
                  <div className="flex items-center gap-1 ml-2">
                    {canRenumber && (
                      <Button size="sm" variant="ghost" title="Edit bill number"
                        onClick={(e) => { e.preventDefault(); setNumTarget(r); setNumNew(billNo(r.invoice_number, "")); setNumReason(""); }}>
                        <Hash className="h-4 w-4" />
                      </Button>
                    )}
                    {canEditPaymentMode && (
                      <Button size="sm" variant="ghost" title="Change payment mode"
                        onClick={(e) => { e.preventDefault(); setPayModeTarget({
                          id: r.id, invoice_number: billNo(r.invoice_number), property_id: propertyId!,
                          booking_id: r.booking_id, status: r.status, is_deleted: r.is_deleted,
                          settled_at: r.settled_at ?? null,
                        }); }}>
                        <Wallet className="h-4 w-4" />
                      </Button>
                    )}
                    {canEdit && (
                      <Button size="sm" variant="ghost"
                        onClick={() => navigate({ to: "/billing/folio/$bookingId", params: { bookingId: r.booking_id }, search: { folio: r.id } })}>
                        <Pencil className="h-4 w-4" />
                      </Button>
                    )}
                    {canDelete && (
                      <Button size="sm" variant="ghost" title="Void bill"
                        className="text-destructive hover:text-destructive"
                        onClick={() => setDelTarget(r)}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                )}
                {voided && (
                  <div className="flex items-center gap-1 ml-2">
                    {canEditPaymentMode && (
                      <Button size="sm" variant="ghost" title="Change payment mode"
                        onClick={(e) => { e.preventDefault(); setPayModeTarget({
                          id: r.id, invoice_number: billNo(r.invoice_number), property_id: propertyId!,
                          booking_id: r.booking_id, status: r.status, is_deleted: r.is_deleted,
                          settled_at: r.settled_at ?? null,
                        }); }}>
                        <Wallet className="h-4 w-4" />
                      </Button>
                    )}
                    {canDelete && (
                      <Button size="sm" variant="ghost" title="Permanently delete voided bill"
                        className="text-destructive hover:text-destructive"
                        onClick={(e) => { e.preventDefault(); setHardDelTarget(r); setHardDelStep(1); setHardDelPwd(""); setHardDelReason(""); }}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </CardContent>
      </Card>
      )}

      {segTab !== "lodge" && (
        <Card>
          <CardContent className="p-0 divide-y">
            {!loading && !loadError && segRows.length === 0 && <p className="p-4 text-sm text-muted-foreground">No {segTab} bills.</p>}
            {segRows.map((r) => {
              const isComp = !!r.is_complimentary;
                // Room guests pay their food/laundry through the room folio, so
                // the segment bill's own paid_amount stays 0 — showing a
                // "balance" there is misleading.
                const onRoomBill = !r.is_walkin && !!r.booking_id;
                const balance = isComp
                  ? 0
                  : Math.max(0, Number(r.total_amount || 0) - Number(r.paid_amount || 0));

                return (
                  <div key={r.id}
                    className="flex items-center gap-3 px-4 py-3 cursor-pointer hover:bg-muted/50"
                    onClick={() => openViewBill(r)}>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-x-2 gap-y-1 flex-wrap">
                        <div className="font-medium text-sm break-all">{segmentBillNo(r.bill_number)}</div>
                        {isComp ? (
                          <Badge
                            variant="outline"
                            className="uppercase text-[10px] border-emerald-500 text-emerald-600"
                            title={r.complimentary_reason ?? undefined}
                          >
                            Complimentary
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="uppercase text-[10px]">{r.status}</Badge>
                        )}
                        <Badge variant="outline" className="text-[10px] uppercase">{segTab}</Badge>
                        {r.is_walkin && <Badge variant="outline" className="text-[10px]">Walk-in</Badge>}
                      </div>
                      <div className="text-xs text-muted-foreground truncate">
                        {r.guest_name ?? "—"} · {new Date(r.created_at).toLocaleString("en-IN")}
                        {isComp && r.complimentary_reason ? ` · ${r.complimentary_reason}` : ""}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-sm font-medium">{inr(r.total_amount)}</div>
                      <div className="text-xs text-muted-foreground">
                        {isComp ? "No charge" : onRoomBill ? "On room bill" : `Bal ${inr(balance)}`}
                      </div>

                    </div>
                    <Button size="sm" variant="ghost" title="View bill"
                      onClick={(e) => { e.stopPropagation(); openViewBill(r); }}>
                      <Eye className="h-4 w-4" />
                    </Button>
                    <Button size="sm" variant="ghost" title="Print bill"
                      onClick={(e) => { e.stopPropagation(); printSegBill(r); }}>
                      <Printer className="h-4 w-4" />
                    </Button>
                    {(canEdit || canDelete) && (
                      <>
                        {canEdit && (
                        <Button size="sm" variant="ghost" title="Edit bill"
                          onClick={(e) => { e.stopPropagation(); setSegEditTarget({
                            id: r.id, bill_number: r.bill_number, segment: r.segment,
                            status: r.status, total_amount: Number(r.total_amount),
                            paid_amount: Number(r.paid_amount), folio_id: r.folio_id,
                            booking_id: r.booking_id,
                          })}}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                        )}
                        {canDelete && (
                        <Button size="sm" variant="ghost" title="Delete bill"
                          className="text-destructive hover:text-destructive"
                          onClick={(e) => { e.stopPropagation(); setSegDelTarget({
                            id: r.id, bill_number: r.bill_number, segment: r.segment,
                            status: r.status, total_amount: Number(r.total_amount),
                            paid_amount: Number(r.paid_amount), folio_id: r.folio_id,
                            booking_id: r.booking_id,
                          })}}>
                          <Trash2 className="h-4 w-4" />
                        </Button>
                        )}
                      </>
                    )}
                  </div>
                );
              })}
          </CardContent>
        </Card>
      )}

      <ListPagination page={page} total={total} loading={loading} noun="invoices" onPageChange={setPage} />

      {/* Read-only bill view (Food/Laundry) — opened by clicking a row or the eye icon */}
      <Dialog open={!!viewBill} onOpenChange={(o) => { if (!o) setViewBill(null); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 flex-wrap">
              {viewBill ? segmentBillNo(viewBill.bill_number) : "Bill"}
              {viewBill?.is_complimentary ? (
                <Badge variant="outline" className="uppercase text-[10px] border-emerald-500 text-emerald-600">Complimentary</Badge>
              ) : viewBill ? (
                <Badge variant="outline" className="uppercase text-[10px]">{viewBill.status}</Badge>
              ) : null}
              {viewBill && <Badge variant="outline" className="text-[10px] uppercase">{viewBill.segment}</Badge>}
              {viewBill?.is_walkin && <Badge variant="outline" className="text-[10px]">Walk-in</Badge>}
            </DialogTitle>
          </DialogHeader>
          {viewBill && (
            <div className="space-y-3 text-sm">
              <div className="text-muted-foreground text-xs">
                {viewBill.guest_name ?? "Walk-in Guest"}
                {viewRoom ? ` · Room ${viewRoom}` : ""}
                {" · "}{new Date(viewBill.settled_at ?? viewBill.created_at).toLocaleString("en-IN", { hour12: false })}
                {viewBill.is_complimentary && viewBill.complimentary_reason ? ` · ${viewBill.complimentary_reason}` : ""}
              </div>
              {viewLoading ? (
                <p className="text-xs text-muted-foreground py-4 text-center">Loading items…</p>
              ) : viewItems.length === 0 ? (
                <p className="text-xs text-muted-foreground py-4 text-center">No items on this bill.</p>
              ) : (
                <div className="border rounded-md overflow-hidden">
                  <table className="w-full text-xs">
                    <thead className="bg-muted/50">
                      <tr>
                        <th className="text-left px-2 py-1.5 font-medium">Item</th>
                        <th className="text-right px-2 py-1.5 font-medium">Qty</th>
                        <th className="text-right px-2 py-1.5 font-medium">Rate</th>
                        <th className="text-right px-2 py-1.5 font-medium">Amount</th>
                        <th className="text-right px-2 py-1.5 font-medium">GST</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {viewItems.map((it, i) => (
                        <tr key={i}>
                          <td className="px-2 py-1.5">{it.description}</td>
                          <td className="px-2 py-1.5 text-right">{it.qty}</td>
                          <td className="px-2 py-1.5 text-right">{inr(Number(it.rate))}</td>
                          <td className="px-2 py-1.5 text-right">{inr(Number(it.amount))}</td>
                          <td className="px-2 py-1.5 text-right text-muted-foreground">
                            {inr(Number(it.gst_amount))}{Number(it.gst_rate) > 0 ? ` (${it.gst_rate}%)` : ""}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {(() => {
                const sub = viewItems.reduce((s, i) => s + Number(i.amount || 0), 0);
                const gst = viewItems.reduce((s, i) => s + Number(i.gst_amount || 0), 0);
                const onRoomBill = !viewBill.is_walkin && !!viewBill.booking_id;
                const balance = viewBill.is_complimentary
                  ? 0
                  : Math.max(0, Number(viewBill.total_amount || 0) - Number(viewBill.paid_amount || 0));
                return (
                  <div className="space-y-1 text-xs border-t pt-2">
                    <div className="flex justify-between"><span className="text-muted-foreground">Subtotal</span><span>{inr(sub)}</span></div>
                    <div className="flex justify-between"><span className="text-muted-foreground">GST</span><span>{inr(gst)}</span></div>
                    <div className="flex justify-between font-medium text-sm"><span>Total</span><span>{inr(Number(viewBill.total_amount))}</span></div>
                    {!viewBill.is_complimentary && (
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Balance</span>
                        <span>{onRoomBill ? "On room bill" : inr(balance)}</span>
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setViewBill(null)}>Close</Button>
            {viewBill && (
              <Button onClick={() => printSegBill(viewBill)}>
                <Printer className="h-4 w-4 mr-1" /> Print bill
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <SegmentBillEditDialog
        bill={segEditTarget}
        propertyId={propertyId}
        open={!!segEditTarget}
        onClose={() => setSegEditTarget(null)}
        onSaved={() => setSegRefresh((n) => n + 1)}
      />
      <SegmentBillDeleteDialog
        bill={segDelTarget}
        propertyId={propertyId}
        open={!!segDelTarget}
        onClose={() => setSegDelTarget(null)}
        onDeleted={() => setSegRefresh((n) => n + 1)}
      />

      <ChangePaymentModeDialog
        folio={payModeTarget}
        open={!!payModeTarget}
        onOpenChange={(o) => { if (!o) setPayModeTarget(null); }}
        onSaved={() => { setPayModeTarget(null); load(); }}
      />

      {canViewAudit && audit && auditRows.length > 0 && (
        <Card className="mt-4">
          <CardContent className="p-0">
            <div className="px-4 py-2 border-b bg-muted/30 text-xs font-medium uppercase tracking-wider">
              Bill Audit Trail (Deletes &amp; Renumbering)
            </div>
            <div className="divide-y">
              {auditRows.map((a) => (
                <div key={a.id} className="px-4 py-2 text-xs flex flex-wrap gap-x-4 gap-y-1">
                  <span className="text-muted-foreground w-40">{new Date(a.created_at).toLocaleString("en-IN")}</span>
                  <Badge variant="outline" className="text-[10px]">{a.action_type}</Badge>
                  <span className="font-medium">{a.reference_label ?? ""}</span>
                  {a.action_type === "BILL_NUMBER_EDITED" && (
                    <span className="text-muted-foreground">
                      {String((a.details as any)?.old_number ?? "")} → {String((a.details as any)?.new_number ?? "")}
                    </span>
                  )}
                  <span className="text-muted-foreground">by {a.user_name ?? "—"}</span>
                  {(a.details as any)?.reason && (
                    <span className="text-muted-foreground italic">"{String((a.details as any).reason)}"</span>
                  )}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      <Dialog open={!!delTarget} onOpenChange={(o) => { if (!o) { setDelTarget(null); setDelReason(""); } }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Void bill?</DialogTitle></DialogHeader>
          {delTarget && (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">
                Void bill <b>{billNo(delTarget.invoice_number)}</b>? This bill will be voided but the bill number
                will be retained for audit continuity.
              </p>
              {Number(delTarget.paid_amount ?? 0) > 0 && (
                <p className="rounded-md border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900">
                  This bill has payments of {inr(Number(delTarget.paid_amount))} recorded. Voiding it will
                  leave those payments unattached — reattach or refund them afterwards.
                </p>
              )}
              <div className="space-y-1">
                <Label>Reason (required)</Label>
                <Input value={delReason} onChange={(e) => setDelReason(e.target.value)}
                  placeholder="Why is this bill being voided?" />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => { setDelTarget(null); setDelReason(""); }}>Cancel</Button>
            <Button variant="destructive" onClick={confirmDelete} disabled={busy || !delReason.trim()}>
              {busy ? "Voiding…" : "Void Bill"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Hard-delete voided bill */}
      <Dialog open={!!hardDelTarget} onOpenChange={(o) => !o && setHardDelTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="h-5 w-5" />
              {hardDelStep === 1
                ? `Permanently delete ${billNo(hardDelTarget?.invoice_number)}?`
                : "Confirm with your password"}
            </DialogTitle>
          </DialogHeader>
          {hardDelStep === 1 && (
            <div className="space-y-2 text-sm">
              <p className="text-muted-foreground">
                This voided bill will be <b>permanently deleted</b>, including all its
                line items and payments. A full snapshot is retained in the audit log,
                but the bill row itself cannot be recovered.
              </p>
              <div className="pt-2">
                <Label className="text-xs">Reason (optional)</Label>
                <Input value={hardDelReason} onChange={(e) => setHardDelReason(e.target.value)} placeholder="e.g. cleaning up duplicate voids" />
              </div>
            </div>
          )}
          {hardDelStep === 2 && (
            <div className="space-y-2">
              <Label className="text-xs">Enter your account password to confirm</Label>
              <Input type="password" value={hardDelPwd} onChange={(e) => setHardDelPwd(e.target.value)} autoFocus />
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setHardDelTarget(null)}>Cancel</Button>
            {hardDelStep === 1 ? (
              <Button variant="destructive" onClick={() => setHardDelStep(2)}>Proceed</Button>
            ) : (
              <Button variant="destructive" disabled={!hardDelPwd || busy} onClick={confirmHardDelete}>
                {busy ? "Verifying…" : "Verify & Delete Permanently"}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit bill number */}
      <Dialog open={!!numTarget} onOpenChange={(o) => !o && setNumTarget(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Edit bill number</DialogTitle></DialogHeader>
          {numTarget && (
            <div className="space-y-3">
              <div>
                <Label className="text-xs">Current</Label>
                <div className="font-mono text-sm">{billNo(numTarget.invoice_number)}</div>
              </div>
              <div>
                <Label className="text-xs">New bill number</Label>
                <Input value={numNew} onChange={(e) => setNumNew(e.target.value)} autoFocus />
                <p className="text-[11px] text-muted-foreground mt-1">
                  Must be unique among active bills in the same series (prefix must match).
                </p>
              </div>
              <div>
                <Label className="text-xs">Reason (optional)</Label>
                <Input value={numReason} onChange={(e) => setNumReason(e.target.value)} />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setNumTarget(null)}>Cancel</Button>
            <Button onClick={confirmEditNumber} disabled={busy || !numNew.trim()}>
              {busy ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}