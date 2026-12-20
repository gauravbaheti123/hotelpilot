import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, useCallback, useMemo, memo, useRef } from "react";
import { AppShell } from "@/components/AppShell";
import { MaintenanceRoomCard } from "@/components/MaintenanceRoomCard";
import { NeedsCleaningRoomCard } from "@/components/NeedsCleaningRoomCard";
import { useAuth } from "@/hooks/use-auth";
import { useCurrentProperty } from "@/hooks/use-property";
import { supabase } from "@/integrations/supabase/client";
import { fetchBanquetScope, isBanquetRecord } from "@/lib/banquetScope";
import { isHoldPayment } from "@/lib/billing";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useFolioOpener } from "@/components/FolioOpenButton";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { BedDouble, LogIn, LogOut, IndianRupee, Building2, Users, UtensilsCrossed, ChevronDown, ChevronRight, DoorOpen, Sparkles, Wrench, PartyPopper, CheckCircle2, Receipt } from "lucide-react";
import { CheckoutDialog } from "@/components/CheckoutDialog";
import { AddChargesDialog } from "@/components/AddChargesDialog";
import { PunchChargeDialog } from "@/components/PunchChargeDialog";
import { KotHistoryDialog } from "@/components/KotHistoryDialog";
import { SettleFoodBillDialog } from "@/components/SettleFoodBillDialog";

import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
// Bell moved to global header (AppShell). Reminders section removed here.
import { ACTIVITY, logActivity, userDisplayName } from "@/lib/activityLog";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import {
  loadEventSummaries, checkInBlock,
  type EventBlockSummary, type EventBlockRecord,
} from "@/lib/eventRoomBlocks";
import { CalendarDays } from "lucide-react";
import { SuperadminDashboard as PlatformSuperadminDashboard } from "@/components/SuperadminDashboard";
import { useSuperadminView } from "@/lib/superadmin-view";
import { InvoiceListPanel } from "@/components/InvoiceListPanel";
import { usePermissions } from "@/hooks/use-permissions";
import {
  AssignRoomDialog,
  loadUnassignedReservations,
  type UnassignedReservation,
} from "@/components/AssignRoomDialog";

import { RequirePermission } from "@/components/RequirePermission";
import { useRegisterRefresh } from "@/components/PullToRefresh";
import { reportQueryError, guardQuery } from "@/lib/queryError";
import { toastError } from "@/lib/errorMessage";
import { ROOM_STATUS_COLORS, PENDING_FOOD_BADGE, roomStatusColor } from "@/lib/roomStatusColors";
export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({ meta: [{ title: "Dashboard \u2014 HotelPilot" }, { name: "description", content: "Manage dashboard in HotelPilot." }, { property: "og:title", content: "Dashboard \u2014 HotelPilot" }, { property: "og:description", content: "Manage dashboard in HotelPilot." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: () => (<RequirePermission module="dashboard"><DashboardRouter /></RequirePermission>),
});

function DashboardRouter() {
  const { user, roles, loading } = useAuth();
  const { isViewing } = useSuperadminView();
  if (loading) return null;
  const isSuper =
    roles.includes("superadmin") ||
    (user?.email ?? "").toLowerCase() === "growth@hotelpilot.in";
  if (isSuper && !isViewing) return <PlatformSuperadminDashboard />;
  return <DashboardPage />;
}

type Room = {
  id: string;
  room_number: string;
  status: "vacant" | "occupied" | "blocked" | "maintenance";
  housekeeping_status: "clean" | "dirty" | "inspected" | "out_of_order";
  category_id: string | null;
  floor: string | null;
  /** Free-text reason shown on the dashboard tile while a room is under maintenance. */
  maintenance_note?: string | null;
};

type RoomCategory = { id: string; name: string };

type StaffOpt = { id: string; name: string };
type TileKind = "vacant" | "occupied" | "dirty" | "maintenance";

type ScheduleRow = {
  id: string;
  booking_number: string;
  balance_amount: number;
  guest_name: string | null;
  room_numbers: string;
};

type PendingFood = {
  bookingId: string;
  amount: number;
  count: number;
  lastAt: string | null;
  items: string;
};

type PendingFoodRow = {
  roomId: string;
  roomNumber: string;
  bookingId: string;
  guestName: string | null;
  amount: number;
  items: string;
  lastAt: string | null;
};

/** Dine-in restaurant table (Masters → Restaurant Tables). */
type RestaurantTable = {
  id: string;
  name: string;
  area: string | null;
  capacity: number | null;
};

/** The open walk-in food bill currently running on a table. */
type TableBill = {
  id: string;
  /** Every open bill on this table — the shown amount covers all of them. */
  ids: string[];
  bill_number: string;
  guest_name: string | null;
  amount: number;
  since: string | null;
};

type OccInfo = {
  bookingId: string;
  guestName: string | null;
  checkIn: string | null;
  checkOut: string | null;
  checkInTime: string | null;
  checkOutTime: string | null;
  balance: number;
  roomCount: number;
};

type RoomEventInfo = {
  blockId: string;
  bookingId: string;
  eventBookingId: string;
  eventName: string;
  guestName: string | null;
  guestMobile: string | null;
  checkin: string;
  checkout: string;
  status: EventBlockRecord["status"];
  pending: number;
};

function todayISO() {
  const d = new Date();
  const tz = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - tz).toISOString().slice(0, 10);
}

function DashboardPage() {
  const { user, roles } = useAuth();
  const isSuperadmin = roles.includes("superadmin");
  const { current, currentId } = useCurrentProperty();

  if (isSuperadmin && !currentId) {
    return <SuperadminDashboard email={user?.email ?? ""} />;
  }
  return (
    <OwnerDashboard
      propertyId={currentId}
      propertyName={current?.name ?? ""}
      propertyCity={current?.city ?? ""}
      email={user?.email ?? ""}
      userId={user?.id ?? ""}
      isSuperadmin={isSuperadmin}
    />
  );
}

function SuperadminDashboard({ email }: { email: string }) {
  const [counts, setCounts] = useState({ properties: 0, rooms: 0, staff: 0, revenue: 0 });
  useEffect(() => {
    (async () => {
      const today = todayISO();
      const [p, r, s, pay] = await Promise.all([
        supabase.from("properties").select("id", { count: "exact", head: true }),
        supabase.from("rooms").select("id", { count: "exact", head: true }),
        supabase.from("user_roles").select("user_id", { count: "exact", head: true }).neq("role", "superadmin"),
        supabase.from("payments").select("amount,mode,booking_id,folio_id").gte("paid_at", `${today}T00:00:00`).lte("paid_at", `${today}T23:59:59`),
      ]);
      // Banquet event-block collections are excluded from operational revenue.
      const scope = await fetchBanquetScope(null);
      // "Bill On Hold" is a marker, not collected money.
      const revenue = ((pay.data ?? []) as any[])
        .filter((x) => !isBanquetRecord(scope, x) && !isHoldPayment(x.mode))
        .reduce((a, x) => a + Number(x.amount || 0), 0);
      setCounts({ properties: p.count ?? 0, rooms: r.count ?? 0, staff: s.count ?? 0, revenue });
    })();
  }, []);
  const name = email ? email.split("@")[0] : "growth";
  return (
    <AppShell title="Dashboard">
      <div className="max-w-6xl space-y-6">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">Welcome, {name}</h2>
          <p className="text-sm text-muted-foreground">HotelPilot Super Admin</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Kpi label="Total Properties" value={counts.properties} icon={Building2} />
          <Kpi label="Total Rooms" value={counts.rooms} icon={BedDouble} />
          <Kpi label="Total Staff" value={counts.staff} icon={Users} />
          <Kpi label="Today's Revenue" value={`₹${counts.revenue.toLocaleString("en-IN")}`} icon={IndianRupee} />
        </div>
      </div>
    </AppShell>
  );
}

function OwnerDashboard({
  propertyId,
  propertyName,
  propertyCity,
  email,
  userId,
  isSuperadmin,
}: {
  propertyId: string | null;
  propertyName: string;
  propertyCity: string;
  email: string;
  userId: string;
  isSuperadmin: boolean;
}) {
  const [name, setName] = useState<string>(email ? email.split("@")[0] : "");
  const [viewDate, setViewDate] = useState<string>(todayISO());
  const [kpi, setKpi] = useState({ occupied: 0, arrivals: 0, departures: 0, revenue: 0 });
  const [rooms, setRooms] = useState<Room[]>([]);
  const [categories, setCategories] = useState<RoomCategory[]>([]);
  const [occupiedRoomIds, setOccupiedRoomIds] = useState<Set<string>>(new Set());
  const [bookingByRoom, setBookingByRoom] = useState<Map<string, string>>(new Map());
  const [arrivals, setArrivals] = useState<ScheduleRow[]>([]);
  const [departures, setDepartures] = useState<ScheduleRow[]>([]);
  const [staff, setStaff] = useState<StaffOpt[]>([]);
  const [modalRoom, setModalRoom] = useState<Room | null>(null);
  const [checkoutBookingId, setCheckoutBookingId] = useState<string | null>(null);
  const [extraBedBookingId, setExtraBedBookingId] = useState<string | null>(null);
  const [pendingFoodByRoom, setPendingFoodByRoom] = useState<Map<string, PendingFood>>(new Map());
  const [pendingFoodRows, setPendingFoodRows] = useState<PendingFoodRow[]>([]);
  const [showPendingFood, setShowPendingFood] = useState(false);
  const [occInfoByRoom, setOccInfoByRoom] = useState<Map<string, OccInfo>>(new Map());
  const [events, setEvents] = useState<EventBlockSummary[]>([]);
  const [eventBlockByRoom, setEventBlockByRoom] = useState<Map<string, RoomEventInfo>>(new Map());
  const [bulkCheckinEvent, setBulkCheckinEvent] = useState<EventBlockSummary | null>(null);
  const [bulkCheckoutEvent, setBulkCheckoutEvent] = useState<EventBlockSummary | null>(null);
  // Sequential bulk checkout queue — each booking runs through the standard CheckoutDialog.
  const [checkoutQueue, setCheckoutQueue] = useState<string[]>([]);
  const [singleAssignBlock, setSingleAssignBlock] = useState<EventBlockRecord | null>(null);
  const [grouping, setGrouping] = useState<"category" | "floor">("category");
  const [unassigned, setUnassigned] = useState<UnassignedReservation[]>([]);
  const [assignTarget, setAssignTarget] = useState<UnassignedReservation | null>(null);
  const [segment, setSegment] = useState<"rooms" | "food" | "laundry">("rooms");
  // Phase 73 — top-level dashboard view toggle (Rooms / Overview / Invoices).
  const [dashView, setDashView] = useState<"rooms" | "overview" | "invoices">("rooms");
  const [segmentPendingByRoom, setSegmentPendingByRoom] = useState<
    Map<string, { amount: number; count: number; bills: Array<{ id: string; bill_number: string; amount: number }> }>
  >(new Map());
  const [segmentReloadTick, setSegmentReloadTick] = useState(0);
  const [punchTarget, setPunchTarget] = useState<{
    segment: "food" | "laundry";
    bookingId: string | null;
    roomId: string | null;
    roomNumber: string | null;
    guestName: string | null;
    tableId?: string | null;
  } | null>(null);
  const [tables, setTables] = useState<RestaurantTable[]>([]);
  const [tableBills, setTableBills] = useState<Map<string, TableBill>>(new Map());
  /** Counter settlement target for an occupied dine-in table. */
  const [settleTable, setSettleTable] = useState<{ billId: string; billIds: string[]; billNumber: string; amount: number; guestLabel: string | null } | null>(null);

  const [kotHistoryTarget, setKotHistoryTarget] = useState<{
    segment: "food" | "laundry";
    bookingId: string | null;
    roomId: string | null;
    roomNumber: string | null;
    guestName: string | null;
    tableId?: string | null;
    tableName?: string | null;
  } | null>(null);
  const navigate = useNavigate();
  const { openFolio, picker: folioPicker } = useFolioOpener();

  useEffect(() => {
    if (!userId) return;
    supabase.from("profiles").select("name").eq("id", userId).maybeSingle()
      .then(guardQuery("profiles")).then(({ data }) => { if (data?.name) setName(data.name); });
  }, [userId]);

  // Load persisted room grouping preference for this property
  useEffect(() => {
    if (!propertyId) return;
    let cancelled = false;
    supabase.from("property_settings").select("room_grouping").eq("property_id", propertyId).maybeSingle()
      .then(guardQuery("property settings")).then(({ data }) => {
        if (cancelled) return;
        const g = (data as any)?.room_grouping;
        if (g === "floor" || g === "category") setGrouping(g);
      });
    return () => { cancelled = true; };
  }, [propertyId]);

  async function changeGrouping(next: "category" | "floor") {
    setGrouping(next);
    if (!propertyId) return;
    const { error } = await supabase.from("property_settings").upsert(
      { property_id: propertyId, room_grouping: next } as any,
      { onConflict: "property_id" },
    );
    if (error) toast.error("Couldn't save grouping preference");
  }

  const reload = useCallback(async () => {
    if (!propertyId) return;
    const date = viewDate;
    const isToday = date === todayISO();
    // Single consolidated RPC replaces the 6 sequential selects that used to
    // run here — 1 network round-trip and 1 SQL join plan instead of 6.
    const { data: gridData, error: gridErr } = await supabase.rpc(
      "dashboard_grid" as any,
      { _property_id: propertyId, _date: date, _include_kots: isToday },
    );
    if (gridErr) {
      console.warn("dashboard_grid rpc failed", gridErr);
      const code = String((gridErr as any)?.code ?? "");
      const msg = String((gridErr as any)?.message ?? "");
      const isAuthLoss =
        code === "42501" ||
        code === "PGRST301" ||
        /permission denied/i.test(msg) ||
        /jwt|refresh token|not authenticated/i.test(msg);
      if (isAuthLoss) {
        const { data: sess } = await supabase.auth.getSession();
        if (!sess.session) {
          toast.error("Your session expired. Please sign in again.");
          try { await supabase.auth.signOut(); } catch { /* ignore */ }
          if (typeof window !== "undefined") window.location.href = "/login";
          return;
        }
      }
      reportQueryError("dashboard", gridErr);
      return;
    }
    const grid: any = gridData ?? {};
    const arrRows: any[] = grid.arrivals ?? [];
    const depRows: any[] = grid.departures ?? [];
    const rmsRows: any[] = grid.rooms ?? [];
    const activeBRRows: any[] = grid.active_booking_rooms ?? [];
    const revenue = Number(grid.payments_total ?? 0);

      const occSet = new Set<string>(
        activeBRRows.map((b: any) => b.room_id).filter(Boolean),
      );
      const bMap = new Map<string, string>();
      const oMap = new Map<string, OccInfo>();
      activeBRRows.forEach((b: any) => {
        if (b.room_id && b.booking_id) bMap.set(b.room_id, b.booking_id);
        if (b.room_id) {
          oMap.set(b.room_id, {
            bookingId: b.booking_id,
            guestName: b.guest_name ?? null,
            checkIn: b.check_in ?? null,
            checkOut: b.check_out ?? null,
            checkInTime: b.check_in_time ?? null,
            checkOutTime: b.check_out_time ?? null,
            balance: Number(b.balance_amount || 0),
            roomCount: Number(b.room_count || 1),
          });
        }
      });
      setOccupiedRoomIds(occSet);
      setBookingByRoom(bMap);
      setOccInfoByRoom(oMap);

      // NOTE: this screen is READ-ONLY. It never repairs rooms.status.
      // Room occupancy on the grid is derived from live booking_rooms rows
      // (see dashboard_grid.active_booking_rooms), so a stale rooms.status
      // flag cannot produce a ghost tile here. Any genuine drift must be
      // fixed by the state-changing flows (check-in / checkout / shift),
      // not papered over on page load.
      setKpi({
        occupied: occSet.size,
        arrivals: arrRows.length,
        departures: depRows.length,
        revenue,
      });
      const mapRow = (b: any): ScheduleRow => ({
        id: b.id,
        booking_number: b.booking_number,
        balance_amount: Number(b.balance_amount || 0),
        guest_name: b.guest_name ?? null,
        room_numbers: b.room_numbers ?? "—",
      });
      setArrivals(arrRows.map(mapRow));
      setDepartures(depRows.map(mapRow));
      // Maintenance narration lives on rooms.maintenance_note; the grid RPC
      // doesn't return it, so pull it only for the rooms that are out of order.
      const maintIds = rmsRows
        .filter((r: any) => r.status === "maintenance" || r.housekeeping_status === "out_of_order")
        .map((r: any) => r.id);
      const maintNotes: Record<string, string> = {};
      if (maintIds.length) {
        const { data: mn, error: mnErr } = await supabase
          .from("rooms")
          .select("id,maintenance_note")
          .in("id", maintIds);
        if (mnErr) reportQueryError("room maintenance notes", mnErr);
        for (const row of (mn ?? []) as any[]) {
          if (row.maintenance_note) maintNotes[row.id] = row.maintenance_note as string;
        }
      }
      setRooms(rmsRows.map((r: any) => ({ ...r, maintenance_note: maintNotes[r.id] ?? null })) as Room[]);

      // Steps 3, 5 and 6 have no data dependency on each other, so they run in
      // parallel. Only the guest backfill (step 4) truly needs the food-bill
      // result, so it stays sequenced after the Promise.all resolves.
      // Pending food per room — SINGLE SOURCE OF TRUTH: open segment_bills (segment = 'food').
      // The legacy kot_orders flow was removed in Phase 17; never read it here again or the
      // Lodge room badge will drift from the Food segment tab / checkout block.
      const [foodRes, eventRes, unassignedRes] = await Promise.all([
        supabase
          .from("segment_bills" as any)
          .select("id,room_id,booking_id,total_amount,created_at,segment_bill_items(description,qty)")
          .eq("property_id", propertyId)
          .eq("segment", "food")
          .eq("status", "open")
          .eq("is_walkin", false),
        loadEventSummaries(propertyId).catch((e) => {
          console.warn("loadEventSummaries failed", e);
          return null;
        }),
        loadUnassignedReservations(propertyId).catch((e) => {
          console.warn("loadUnassignedReservations failed", e);
          return null;
        }),
      ]);

      const pfMap = new Map<string, PendingFood>();
      {
        const { data: fbills, error: __qe2 } = foodRes as any;
        if (__qe2) reportQueryError("segment bills", __qe2);
        (fbills ?? []).forEach((b: any) => {
          if (!b.room_id || !b.booking_id) return;
          const prev = pfMap.get(b.room_id) ?? { bookingId: b.booking_id, amount: 0, count: 0, lastAt: null, items: "" };
          const itemSummary = (b.segment_bill_items ?? []).map((i: any) => `${i.description}×${i.qty}`).join(", ");
          prev.amount += Number(b.total_amount || 0);
          prev.count += 1;
          prev.lastAt = !prev.lastAt || b.created_at > prev.lastAt ? b.created_at : prev.lastAt;
          prev.items = prev.items ? `${prev.items}; ${itemSummary}` : itemSummary;
          prev.bookingId = b.booking_id;
          pfMap.set(b.room_id, prev);
        });
      }
      setPendingFoodByRoom(pfMap);

      // Build per-row list for the collapsible section
      const guestByBooking = new Map<string, string | null>();
      arrRows.concat(depRows).forEach((b: any) => guestByBooking.set(b.id, b.guest_name ?? null));
      const roomNumberById = new Map<string, string>(rmsRows.map((r: any) => [r.id, r.room_number]));
      const missingBookingIds = Array.from(new Set(Array.from(pfMap.values()).map((v) => v.bookingId)))
        .filter((bid) => !guestByBooking.has(bid));
      if (missingBookingIds.length > 0) {
        const { data: gb, error: __qe3 } = await supabase
          .from("bookings")
          .select("id, guests:guest_id(name)")
          .in("id", missingBookingIds);
        if (__qe3) reportQueryError("bookings", __qe3);
        (gb ?? []).forEach((b: any) => guestByBooking.set(b.id, b.guests?.name ?? null));
      }
      const rows: PendingFoodRow[] = [];
      pfMap.forEach((v, roomId) => {
        if (v.amount <= 0) return;
        rows.push({
          roomId,
          roomNumber: roomNumberById.get(roomId) ?? "—",
          bookingId: v.bookingId,
          guestName: guestByBooking.get(v.bookingId) ?? null,
          amount: v.amount,
          items: v.items,
          lastAt: v.lastAt,
        });
      });
      rows.sort((a, b) => a.roomNumber.localeCompare(b.roomNumber, undefined, { numeric: true }));
      setPendingFoodRows(rows);

      // Event room blocks for the selected date
      if (eventRes) {
        const summaries = eventRes;
        // Filter blocks to those covering the selected date
        const filtered = summaries
          .map((ev) => ({
            ...ev,
            blocks: ev.blocks.filter((b) => b.checkin_date <= date && b.checkout_date > date),
          }))
          .filter((ev) => ev.blocks.length > 0)
          .map((ev) => ({
            ...ev,
            blocked: ev.blocks.filter((b) => b.status === "blocked").length,
            checked_in: ev.blocks.filter((b) => b.status === "checked_in").length,
            checked_out: ev.blocks.filter((b) => b.status === "checked_out").length,
            total: ev.blocks.length,
          }));
        setEvents(filtered);
        const map = new Map<string, RoomEventInfo>();
        // Populate the per-room event map from ALL blocks (not just those
        // active on the selected date) so any room whose DB status is
        // "blocked" always surfaces its event name + guest name on the tile.
        summaries.forEach((ev) => ev.blocks.forEach((b) => {
          if (!b.room_id) return;
          if (b.status === "checked_out" || b.status === "cancelled") return;
          map.set(b.room_id, {
            blockId: b.id,
            bookingId: b.booking_id ?? "",
            eventBookingId: ev.event_booking_id,
            eventName: ev.event_name,
            guestName: b.guest_name,
            guestMobile: b.guest_mobile,
            checkin: b.checkin_date,
            checkout: b.checkout_date,
            status: b.status,
            pending: 0,
          });
        }));
        setEventBlockByRoom(map);
      }

      // Load reservations without an assigned room (future stays only). These
      // do NOT attach to any room tile — they surface in a separate panel.
      if (unassignedRes) setUnassigned(unassignedRes);
  }, [propertyId, viewDate]);

  useEffect(() => { reload(); }, [reload]);

  // Pull-to-refresh (native shell only).
  useRegisterRefresh(reload);

  // Segment view: load per-room open Food/Laundry bill totals when the
  // Food or Laundry tab is active. Only room-linked (non-walkin) OPEN bills
  // are surfaced against room tiles.
  useEffect(() => {
    if (!propertyId) return;
    if (segment === "rooms") { setSegmentPendingByRoom(new Map()); return; }
    let cancelled = false;
    (async () => {
      const { data, error } = await supabase
        .from("segment_bills" as any)
        .select("id,bill_number,room_id,total_amount,paid_amount,segment,status,is_walkin")
        .eq("property_id", propertyId)
        .eq("segment", segment)
        .eq("status", "open")
        .eq("is_walkin", false);
      if (cancelled) return;
      if (error) { console.warn("segment bills load failed", error); return; }
      const m = new Map<string, { amount: number; count: number; bills: Array<{ id: string; bill_number: string; amount: number }> }>();
      (data ?? []).forEach((b: any) => {
        if (!b.room_id) return;
        const bal = Math.max(0, Number(b.total_amount || 0) - Number(b.paid_amount || 0));
        const prev = m.get(b.room_id) ?? { amount: 0, count: 0, bills: [] };
        prev.amount += bal;
        prev.count += 1;
        prev.bills.push({ id: b.id, bill_number: b.bill_number, amount: bal });
        m.set(b.room_id, prev);
      });
      setSegmentPendingByRoom(m);
    })();
    return () => { cancelled = true; };
  }, [propertyId, segment, viewDate, segmentReloadTick]);

  // Restaurant tables + their open walk-in food bills (Food tab only).
  useEffect(() => {
    if (!propertyId || segment !== "food") { setTables([]); setTableBills(new Map()); return; }
    let cancelled = false;
    (async () => {
      const [tRes, bRes] = await Promise.all([
        supabase.from("restaurant_tables" as any)
          .select("id,name,area,capacity,sort_order")
          .eq("property_id", propertyId)
          .eq("is_active", true)
          .order("sort_order", { ascending: true }),
        supabase.from("segment_bills" as any)
          .select("id,bill_number,table_id,guest_name,total_amount,paid_amount,created_at")
          .eq("property_id", propertyId)
          .eq("segment", "food")
          .eq("status", "open")
          .not("table_id", "is", null),
      ]);
      if (cancelled) return;
      if (tRes.error) { console.warn("restaurant tables load failed", tRes.error); return; }
      setTables(((tRes.data ?? []) as any[]).map((t) => ({
        id: t.id, name: t.name, area: t.area ?? null, capacity: t.capacity ?? null,
      })));
      const m = new Map<string, TableBill>();
      ((bRes.data ?? []) as any[]).forEach((b) => {
        if (!b.table_id) return;
        const prev = m.get(b.table_id);
        const amount = Number(b.total_amount || 0) + (prev?.amount ?? 0);
        m.set(b.table_id, {
          id: b.id,
          ids: [...(prev?.ids ?? []), b.id],
          bill_number: b.bill_number,
          guest_name: b.guest_name ?? null,
          amount,
          since: prev?.since && prev.since < b.created_at ? prev.since : b.created_at,
        });
      });
      setTableBills(m);
    })();
    return () => { cancelled = true; };
  }, [propertyId, segment, segmentReloadTick]);

  // Realtime: refresh the segment-pending map when segment_bills change.
  useEffect(() => {
    if (!propertyId || segment === "rooms") return;
    const ch = supabase
      .channel(`dashboard-segment-${propertyId}-${segment}`)
      .on("postgres_changes",
        { event: "*", schema: "public", table: "segment_bills", filter: `property_id=eq.${propertyId}` },
        () => { setSegmentReloadTick((n) => n + 1); }
      )
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [propertyId, segment]);

  async function addPendingSegmentToBill(bookingId: string, segment: "food" | "laundry") {
    const segLabel = segment === "food" ? "food" : "laundry";
    try {
      const { data: folioId, error: fErr } = await supabase.rpc("get_or_create_folio", { _booking_id: bookingId });
      if (fErr || !folioId) throw fErr ?? new Error("Folio not created");
      const { data: bills, error: kErr } = await supabase
        .from("segment_bills" as any)
        .select("id,bill_number")
        .eq("booking_id", bookingId)
        .eq("segment", segment)
        .eq("status", "open");
      if (kErr) throw kErr;
      if (!bills || bills.length === 0) { toast.info(`No pending ${segLabel} bills`); return; }
      // One locked, idempotent server call per bill — repeat taps can never
      // create duplicate folio charge lines.
      for (const b of bills as any[]) {
        const { data: res, error: pErr } = await supabase.rpc("post_segment_bill_to_folio" as any, {
          _bill_id: b.id,
          _folio_id: folioId,
          _actor: userId || null,
        } as any);
        if (pErr) throw pErr;
        if (!(res as any)?.ok && (res as any)?.reason !== "no_items") {
          throw new Error(`Could not add ${b.bill_number} to the room bill`);
        }
      }

      toast.success(`Added ${bills.length} ${segLabel} bill(s) to room bill`);
      reload();
    } catch (e: any) {
      toastError(e, "Failed to add to bill");
    }
  }

  useEffect(() => {
    if (!propertyId) return;
    supabase.from("staff").select("id, name").eq("property_id", propertyId).eq("is_active", true).order("name")
      .then(guardQuery("staff")).then(({ data }) => setStaff((data ?? []) as StaffOpt[]));
    supabase.from("room_categories").select("id, name").eq("property_id", propertyId).order("name")
      .then(guardQuery("room categories")).then(({ data }) => setCategories((data ?? []) as RoomCategory[]));
  }, [propertyId]);

  // Live updates: Realtime subscription + 60s polling fallback
  const [liveStatus, setLiveStatus] = useState<"connecting" | "live" | "polling">("connecting");
  // Read inside the interval so the poll sees the CURRENT status without
  // tearing down and re-subscribing the channel on every status change.
  const liveStatusRef = useRef(liveStatus);
  liveStatusRef.current = liveStatus;
  useEffect(() => {
    if (!propertyId) return;
    let cancelled = false;
    const filter = `property_id=eq.${propertyId}`;
    const debouncedReload = (() => {
      let t: ReturnType<typeof setTimeout> | null = null;
      return () => {
        if (cancelled) return;
        if (t) clearTimeout(t);
        t = setTimeout(() => { if (!cancelled) reload(); }, 400);
      };
    })();
    const channel = supabase
      .channel(`dashboard-live-${propertyId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "rooms", filter }, debouncedReload)
      .on("postgres_changes", { event: "*", schema: "public", table: "bookings", filter }, debouncedReload)
      // booking_rooms carries property_id — filter to this property so a
      // sibling tenant's booking activity doesn't fan out to every open
      // dashboard. Prior version subscribed unfiltered which caused
      // cross-tenant reload chatter.
      .on("postgres_changes", { event: "*", schema: "public", table: "booking_rooms", filter }, debouncedReload)
      // NOTE: no kot_orders binding. This screen reads pending food from open
      // segment_bills (Phase 17), so a KOT write has nothing to invalidate
      // here — the segment_bills channel below covers it. Do not re-add.
      .on("postgres_changes", { event: "*", schema: "public", table: "event_room_blocks", filter }, debouncedReload)
      // Pending-food badges come from open segment_bills, so this binding is
      // what keeps the room tiles live after a KOT is punched/settled.
      .on("postgres_changes", { event: "*", schema: "public", table: "segment_bills", filter }, debouncedReload)
      .subscribe((status) => {
        if (cancelled) return;
        if (status === "SUBSCRIBED") setLiveStatus("live");
        else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") setLiveStatus("polling");
      });
    // Visibility-aware polling: no interval while the tab is hidden; on
    // return, refresh immediately and restart the 60s cycle from that point.
    let interval: ReturnType<typeof setInterval> | null = null;
    const startPolling = () => {
      if (interval) clearInterval(interval);
      // PERF: this is a FALLBACK, not a safety net. While realtime is
      // confirmed live the channel already pushes every change, so the tick
      // skips its 4-query reload entirely. It only fetches when the
      // subscription is connecting, errored or closed.
      interval = setInterval(() => {
        if (cancelled) return;
        if (liveStatusRef.current === "live") return;
        reload();
      }, 60_000);
    };
    const stopPolling = () => {
      if (interval) { clearInterval(interval); interval = null; }
    };
    const onVisibility = () => {
      if (cancelled) return;
      if (document.visibilityState === "hidden") stopPolling();
      else { reload(); startPolling(); }
    };
    if (typeof document === "undefined" || document.visibilityState === "visible") startPolling();
    if (typeof document !== "undefined") document.addEventListener("visibilitychange", onVisibility);
    return () => {
      cancelled = true;
      stopPolling();
      if (typeof document !== "undefined") document.removeEventListener("visibilitychange", onVisibility);
      supabase.removeChannel(channel);
    };
  }, [propertyId, reload]);

  return (
    <AppShell
      title="Dashboard"
      onTitleClick={() => setDashView("rooms")}
      titleSlot={
        <div className="inline-flex rounded-md border overflow-hidden text-xs shrink-0">
          {(["rooms", "overview", "invoices"] as const).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setDashView(v)}
              className={`px-3 sm:px-4 h-8 font-medium capitalize transition-colors ${
                dashView === v
                  ? "bg-primary text-primary-foreground"
                  : "bg-background hover:bg-muted"
              }`}
            >
              {v}
            </button>
          ))}
        </div>
      }
    >
      <div className="w-full space-y-6">
        {dashView === "rooms" && (
        <>
        <Card>
          <CardHeader className="pb-3 flex flex-row items-center justify-between gap-4 flex-wrap">
            <CardTitle className="text-base flex items-center gap-2">
              Room Status
              <span
                title={
                  liveStatus === "live" ? "Live — updates in real time"
                  : liveStatus === "polling" ? "Polling — refreshing every 60s"
                  : "Connecting…"
                }
                className="inline-flex items-center gap-1 text-[10px] font-medium uppercase tracking-wide text-muted-foreground"
              >
                <span
                  className={`inline-block h-2 w-2 rounded-full ${
                    liveStatus === "live" ? "bg-emerald-500 animate-pulse"
                    : liveStatus === "polling" ? "bg-slate-400"
                    : "bg-amber-400 animate-pulse"
                  }`}
                />
                {liveStatus === "live" ? "Live" : liveStatus === "polling" ? "Polling" : "…"}
              </span>
            </CardTitle>
            <div className="flex items-center gap-2 flex-wrap">
              <div className="inline-flex rounded-md border overflow-hidden text-xs">
                {(["rooms", "food", "laundry"] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setSegment(s)}
                    className={`px-3 h-8 font-medium transition-colors ${
                      segment === s
                        ? "bg-primary text-primary-foreground"
                        : "bg-background hover:bg-muted"
                    }`}
                  >
                    {s === "rooms" ? "Room" : s === "food" ? "Food" : "Laundry"}
                  </button>
                ))}
              </div>
              {segment !== "rooms" && (
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 text-xs"
                  onClick={() => setPunchTarget({
                    segment: segment as "food" | "laundry",
                    bookingId: null,
                    roomId: null,
                    roomNumber: null,
                    guestName: null,
                  })}
                >
                  Walk-in Sale
                </Button>
              )}
              <Input
                type="date"
                value={viewDate}
                onChange={(e) => setViewDate(e.target.value || todayISO())}
                className="w-40 h-8 text-xs py-1 bg-background"
              />
              {viewDate !== todayISO() && (
                <Button size="sm" variant="outline" className="h-8 text-xs px-2 py-1" onClick={() => setViewDate(todayISO())}>
                  Today
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent>
            {rooms.length === 0 ? (
              <div className="text-sm text-muted-foreground">No rooms configured.</div>
            ) : (
              <RoomGroups
                rooms={rooms}
                categories={categories}
                grouping={grouping}
                occupiedRoomIds={occupiedRoomIds}
                pendingFoodByRoom={pendingFoodByRoom}
                occInfoByRoom={occInfoByRoom}
                eventBlockByRoom={eventBlockByRoom}
                segmentMode={segment}
                segmentPendingByRoom={segmentPendingByRoom}
                onPick={(r) => {
                  if (segment !== "rooms") {
                    const bid = bookingByRoom.get(r.id) ?? null;
                    const occ = occInfoByRoom.get(r.id) ?? null;
                    setPunchTarget({
                      segment: segment as "food" | "laundry",
                      bookingId: bid,
                      roomId: r.id,
                      roomNumber: r.room_number,
                      guestName: occ?.guestName ?? null,
                    });
                    return;
                  }
                  setModalRoom(r);
                }}
                onAddSegmentToBill={(bid, seg) => { void addPendingSegmentToBill(bid, seg); }}
                onSegmentAction={async (r, action) => {
                  if (segment === "rooms") return;
                  const seg = segment as "food" | "laundry";
                  const bid = bookingByRoom.get(r.id) ?? null;
                  const occ = occInfoByRoom.get(r.id) ?? null;
                  if (action === "view_kot") {
                    setKotHistoryTarget({
                      segment: seg,
                      bookingId: bid,
                      roomId: r.id,
                      roomNumber: r.room_number,
                      guestName: occ?.guestName ?? null,
                    });
                    return;
                  }
                  // View Invoice — jump to the Invoices screen, pre-filtered to
                  // this room's latest bill for the active segment.
                  const latest = segmentPendingByRoom.get(r.id)?.bills?.[0]?.bill_number ?? null;
                  navigate({ to: "/billing/invoices", search: { seg, bill: latest ?? undefined } });
                }}
                onPickFood={(r) => {
                  const pf = pendingFoodByRoom.get(r.id);
                  if (pf?.bookingId) navigate({ to: "/front-desk/booking/$id", params: { id: pf.bookingId } });
                }}
                onCheckout={(bid) => setCheckoutBookingId(bid)}
                onAssignEvent={(blk) => {
                  // Inline Name + Mobile capture — no full booking form
                  setSingleAssignBlock(blk);
                }}
                onEventCheckIn={async (blk) => {
                  if (!propertyId || !userId) return;
                  if (!blk.guest_name || !blk.guest_mobile) {
                    // Guest missing name/mobile — open inline capture dialog
                    setSingleAssignBlock(blk);
                    return;
                  }
                  if (!confirm(`Check in ${blk.guest_name} to Room ${blk.room_number}?`)) return;
                  try {
                    await checkInBlock({ propertyId, block: blk, userId });
                    toast.success(`Room ${blk.room_number} checked in`);
                    reload();
                  } catch (e: any) {
                    toastError(e, "Check-in failed");
                  }
                }}
              />
            )}
            {segment === "food" && tables.length > 0 && (
              <TableGroups
                tables={tables}
                bills={tableBills}
                onPick={(t) => {
                  setPunchTarget({
                    segment: "food",
                    bookingId: null,
                    roomId: null,
                    roomNumber: null,
                    guestName: null,
                    tableId: t.id,
                  });
                }}
                onView={(t) => {
                  setKotHistoryTarget({
                    segment: "food",
                    bookingId: null,
                    roomId: null,
                    roomNumber: null,
                    guestName: null,
                    tableId: t.id,
                    tableName: t.name,
                  });
                }}
                onViewInvoice={(t) => {
                  const latest = tableBills.get(t.id)?.bill_number ?? undefined;
                  navigate({ to: "/billing/invoices", search: { seg: "food", bill: latest } });
                }}
                onSettle={(t) => {
                  const bill = tableBills.get(t.id);
                  if (!bill) return;
                  setSettleTable({ billId: bill.id, billIds: bill.ids ?? [bill.id], billNumber: bill.bill_number, amount: Number(bill.amount || 0), guestLabel: bill.guest_name ?? t.name });
                }}
              />
            )}

            <div className="mt-4 flex flex-wrap gap-3 text-xs text-muted-foreground">
              <LegendDot style={{ backgroundColor: ROOM_STATUS_COLORS.vacant.bg, border: `1px solid ${ROOM_STATUS_COLORS.vacant.border}` }} label="Vacant" />
              <LegendDot style={{ backgroundColor: ROOM_STATUS_COLORS.occupied.bg }} label="Occupied" />
              <LegendDot style={{ backgroundColor: ROOM_STATUS_COLORS.overdue.bg }} label="Overdue" />
              <LegendDot style={{ backgroundColor: ROOM_STATUS_COLORS.dirty.bg }} label="Dirty" />
              <LegendDot style={{ backgroundColor: ROOM_STATUS_COLORS.maintenance.bg }} label="Maintenance" />
              <LegendDot style={{ backgroundColor: ROOM_STATUS_COLORS.blocked.bg }} label="Event" />
              <LegendDot style={{ backgroundColor: ROOM_STATUS_COLORS.event_in.bg }} label="Event·In" />
              <LegendDot style={{ backgroundColor: PENDING_FOOD_BADGE.bg }} label="Pending food" />
            </div>
            <div className="mt-4 flex items-center gap-2 border-t pt-3">
              <Label className="text-xs text-muted-foreground">Group rooms by</Label>
              <Select value={grouping} onValueChange={(v) => changeGrouping(v as "category" | "floor")}>
                <SelectTrigger className="h-8 w-36 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="category">Category</SelectItem>
                  <SelectItem value="floor">Floor</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </CardContent>
        </Card>

        </>
        )}

        {dashView === "overview" && (
        <>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Kpi label="Occupied Rooms" value={kpi.occupied} icon={BedDouble} />
          <Kpi
            label="Available Rooms"
            value={rooms.filter((r) =>
              ["vacant", "dirty", "maintenance"].includes(r.status as string),
            ).length}
            icon={DoorOpen}
          />
          <Kpi label="Expected Arrivals" value={kpi.arrivals} icon={LogIn} />
          <Kpi label="Expected Departures" value={kpi.departures} icon={LogOut} />
          <Kpi
            label="Dirty Rooms"
            value={rooms.filter((r) => r.housekeeping_status === "dirty").length}
            icon={Sparkles}
            iconClassName="text-amber-600"
          />
          <Kpi
            label="Maintenance Rooms"
            value={rooms.filter((r) => r.status === "maintenance" || r.housekeeping_status === "out_of_order").length}
            icon={Wrench}
            iconClassName="text-red-600"
          />
          <Kpi
            label="Event / Wedding Rooms"
            value={Array.from(eventBlockByRoom.values()).filter((e) => e.status !== "checked_out").length}
            icon={PartyPopper}
            iconClassName="text-purple-600"
          />
          <Kpi
            label="Ready to Sell"
            value={rooms.filter((r) =>
              r.status === "vacant" && r.housekeeping_status === "clean",
            ).length}
            icon={CheckCircle2}
            iconClassName="text-emerald-600"
          />
        </div>

        {events.length > 0 && (
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <CalendarDays className="h-4 w-4" /> Events
              </CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {events.map((ev) => (
                <div key={ev.event_booking_id} className="border rounded-lg p-3 space-y-2"
                  style={{ borderLeft: "4px solid #7C3AED" }}>
                  <div>
                    <div className="font-semibold">{ev.event_name || "Unnamed Event"}</div>
                    <div className="text-xs text-muted-foreground">{ev.function_type} · {ev.event_date}</div>
                  </div>
                  <div className="text-xs">
                    {ev.blocked} pending · {ev.checked_in} checked in · {ev.checked_out} checked out
                  </div>
                  <div className="flex gap-2">
                    <Button size="sm" variant="outline" disabled={ev.blocked === 0}
                      onClick={() => setBulkCheckinEvent(ev)}>Bulk Check-in</Button>
                    <Button size="sm" variant="outline" disabled={ev.checked_in === 0}
                      onClick={() => setBulkCheckoutEvent(ev)}>Bulk Checkout</Button>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader className="pb-3">
            <button
              type="button"
              className="flex w-full items-center justify-between text-left"
              onClick={() => setShowPendingFood((v) => !v)}
            >
              <CardTitle className="text-base flex items-center gap-2">
                {showPendingFood ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                Pending Food Orders
                <span className="inline-flex items-center justify-center min-w-[1.5rem] h-5 px-1.5 rounded-full bg-amber-500 text-white text-xs font-semibold">
                  {pendingFoodRows.length}
                </span>
              </CardTitle>
              {!showPendingFood && pendingFoodRows.length > 0 && (
                <span className="text-xs text-muted-foreground">
                  ₹{pendingFoodRows.reduce((a, r) => a + r.amount, 0).toLocaleString("en-IN")} unbilled
                </span>
              )}
            </button>
          </CardHeader>
          {showPendingFood && (
            <CardContent>
              {pendingFoodRows.length === 0 ? (
                <div className="text-sm text-muted-foreground">No pending food orders.</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                     <thead>
                      <tr className="text-left text-xs uppercase text-muted-foreground">
                        <th className="py-2 pr-3">Room</th>
                        <th className="py-2 pr-3">Guest</th>
                        <th className="py-2 pr-3">Items</th>
                        <th className="py-2 pr-3 text-right">Amount</th>
                        <th className="py-2 pr-3">Last order</th>
                        <th className="py-2 pr-3"></th>
                      </tr>
                    </thead>
                    <tbody>
                      {pendingFoodRows.map((r) => (
                        <tr key={r.roomId} className="border-t">
                          <td className="py-2 pr-3 font-semibold">{r.roomNumber}</td>
                          <td className="py-2 pr-3">{r.guestName ?? "—"}</td>
                          <td className="py-2 pr-3 max-w-[280px] truncate" title={r.items}>{r.items || "—"}</td>
                          <td className="py-2 pr-3 text-right font-medium">₹{r.amount.toLocaleString("en-IN")}</td>
                          <td className="py-2 pr-3 text-xs text-muted-foreground">
                            {r.lastAt ? new Date(r.lastAt).toLocaleString("en-IN", { dateStyle: "short", timeStyle: "short" }) : "—"}
                          </td>
                          <td className="py-2 pr-3 text-right">
                            <Button size="sm" onClick={() => addPendingSegmentToBill(r.bookingId, "food")}>
                              Add to Bill
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          )}
        </Card>

        <div className="grid gap-4 lg:grid-cols-2">
          <ScheduleCard
            title="Today's Arrivals"
            rows={arrivals}
            actionLabel="Open Booking"
            emptyText="No arrivals scheduled for today."
            showBalance={false}
          />
          <ScheduleCard
            title="Today's Departures"
            rows={departures}
            actionLabel="Checkout"
            emptyText="No departures scheduled for today."
            showBalance
          />
        </div>

        {unassigned.length > 0 && (
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <BedDouble className="h-4 w-4" />
                Unassigned Reservations
                <span className="inline-flex items-center justify-center min-w-[1.5rem] h-5 px-1.5 rounded-full bg-blue-500 text-white text-xs font-semibold">
                  {unassigned.length}
                </span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs uppercase text-muted-foreground">
                      <th className="py-2 pr-3">Booking #</th>
                      <th className="py-2 pr-3">Guest</th>
                      <th className="py-2 pr-3">Category</th>
                      <th className="py-2 pr-3">Stay</th>
                      <th className="py-2 pr-3">Pax</th>
                      <th className="py-2 pr-3 text-right">Rate</th>
                      <th className="py-2 pr-3"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {unassigned.map((r) => (
                      <tr key={r.booking_room_id} className="border-t">
                        <td className="py-2 pr-3 font-medium">
                          <Link
                            to="/front-desk/booking/$id"
                            params={{ id: r.booking_id }}
                            className="text-primary hover:underline"
                          >
                            {r.booking_number}
                          </Link>
                        </td>
                        <td className="py-2 pr-3">{r.guest_name ?? "—"}</td>
                        <td className="py-2 pr-3">{r.category_name}</td>
                        <td className="py-2 pr-3 text-xs">
                          {r.check_in} → {r.check_out}
                        </td>
                        <td className="py-2 pr-3 text-xs">
                          {r.adults}A{r.children > 0 ? ` ${r.children}C` : ""}
                        </td>
                        <td className="py-2 pr-3 text-right">
                          ₹{r.rate.toLocaleString("en-IN")}
                        </td>
                        <td className="py-2 pr-3 text-right">
                          <Button size="sm" onClick={() => setAssignTarget(r)}>
                            Assign Room
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        )}
        </>
        )}

        {dashView === "invoices" && (
          <RequirePermission module="invoices">
            <InvoiceListPanel />
          </RequirePermission>
        )}
      </div>
      <RoomStatusModal
        room={modalRoom}
        kind={
          modalRoom
            ? tileKind(
                modalRoom,
                occupiedRoomIds.has(modalRoom.id) ||
                  eventBlockByRoom.get(modalRoom.id)?.status === "checked_in",
              )
            : null
        }
        bookingId={
          modalRoom
            ? bookingByRoom.get(modalRoom.id) ??
              (eventBlockByRoom.get(modalRoom.id)?.status === "checked_in"
                ? eventBlockByRoom.get(modalRoom.id)?.bookingId || null
                : null)
            : null
        }
        staff={staff}
        onClose={() => setModalRoom(null)}
        onChanged={async () => { await reload(); }}
        onOpenBooking={(bid) => { setModalRoom(null); navigate({ to: "/front-desk/booking/$id", params: { id: bid } }); }}
        onNewBooking={() => {
          const r = modalRoom;
          setModalRoom(null);
          navigate({
            to: "/front-desk/new",
            search: r ? { roomId: r.id, categoryId: r.category_id ?? undefined } : undefined,
          } as any);
        }}
        onCheckout={(bid: string) => { setModalRoom(null); setCheckoutBookingId(bid); }}
        onAddExtraBed={(bid: string) => { setModalRoom(null); setExtraBedBookingId(bid); }}
        onCollectAdvance={(bid: string) => {
          setModalRoom(null);
          void openFolio(bid);
        }}
      />
      {folioPicker}
      <CheckoutDialog
        bookingId={checkoutBookingId}
        open={!!checkoutBookingId}
        skipInvoiceNavigation={checkoutQueue.length > 0}
        onOpenChange={(o: boolean) => {
          if (!o) {
            // Cancelling mid-queue abandons the remaining rooms.
            setCheckoutBookingId(null);
            if (checkoutQueue.length > 0) {
              setCheckoutQueue([]);
              toast.info("Bulk checkout stopped — remaining rooms were not checked out");
            }
          }
        }}
        onDone={() => {
          const [next, ...rest] = checkoutQueue;
          setCheckoutQueue(rest);
          setCheckoutBookingId(next ?? null);
          reload();
        }}
      />
      <AddChargesDialog
        bookingId={extraBedBookingId}
        open={!!extraBedBookingId}
        onOpenChange={(o: boolean) => { if (!o) setExtraBedBookingId(null); }}
        onDone={() => { setExtraBedBookingId(null); reload(); }}
      />
      <BulkCheckinDialog
        event={bulkCheckinEvent}
        propertyId={propertyId}
        userId={userId}
        onClose={() => setBulkCheckinEvent(null)}
        onDone={() => { setBulkCheckinEvent(null); reload(); }}
      />
      <BulkCheckoutDialog
        event={bulkCheckoutEvent}
        onClose={() => setBulkCheckoutEvent(null)}
        onStart={(ids) => {
          setBulkCheckoutEvent(null);
          const [first, ...rest] = ids;
          setCheckoutQueue(rest);
          setCheckoutBookingId(first ?? null);
        }}
      />
      <AssignGuestDialog
        block={singleAssignBlock}
        propertyId={propertyId}
        userId={userId}
        onClose={() => setSingleAssignBlock(null)}
        onDone={() => { setSingleAssignBlock(null); reload(); }}
      />
      {assignTarget && propertyId && (
        <AssignRoomDialog
          open={!!assignTarget}
          onOpenChange={(o) => { if (!o) setAssignTarget(null); }}
          bookingRoomId={assignTarget.booking_room_id}
          propertyId={propertyId}
          bookingId={assignTarget.booking_id}
          bookingNumber={assignTarget.booking_number}
          categoryId={assignTarget.category_id}
          categoryName={assignTarget.category_name}
          currentRate={assignTarget.rate}
          checkIn={assignTarget.check_in}
          checkOut={assignTarget.check_out}
          onDone={() => { setAssignTarget(null); reload(); }}
        />
      )}
      {punchTarget && propertyId && (
        <PunchChargeDialog
          open={!!punchTarget}
          onClose={() => setPunchTarget(null)}
          segment={punchTarget.segment}
          propertyId={propertyId}
          propertyName={propertyName}
          bookingId={punchTarget.bookingId}
          roomId={punchTarget.roomId}
          roomNumber={punchTarget.roomNumber}
          guestName={punchTarget.guestName}
          tableId={punchTarget.tableId ?? null}
          onSaved={() => { setPunchTarget(null); setSegmentReloadTick((n) => n + 1); reload(); }}
        />
      )}
      {kotHistoryTarget && propertyId && (
        <KotHistoryDialog
          open={!!kotHistoryTarget}
          onClose={() => setKotHistoryTarget(null)}
          segment={kotHistoryTarget.segment}
          propertyId={propertyId}
          roomId={kotHistoryTarget.roomId}
          roomNumber={kotHistoryTarget.roomNumber}
          guestName={kotHistoryTarget.guestName}
          bookingId={kotHistoryTarget.bookingId}
          tableId={kotHistoryTarget.tableId ?? null}
          tableName={kotHistoryTarget.tableName ?? null}
          onChanged={() => { setSegmentReloadTick((t) => t + 1); reload(); }}
        />
      )}
      {settleTable && propertyId && (
        <SettleFoodBillDialog
          open={!!settleTable}
          onClose={() => setSettleTable(null)}
          propertyId={propertyId}
          billId={settleTable.billId}
          billIds={settleTable.billIds}
          billNumber={settleTable.billNumber}
          amount={settleTable.amount}
          segment="food"
          walkin
          propertyName={propertyName}
          guestLabel={settleTable.guestLabel}
          onSettled={() => { setSettleTable(null); setSegmentReloadTick((n) => n + 1); }}

        />
      )}

    </AppShell>
  );
}

function RoomGroups({
  rooms, categories, grouping, occupiedRoomIds, pendingFoodByRoom, occInfoByRoom, eventBlockByRoom,
  segmentMode, segmentPendingByRoom,
  onPick, onPickFood, onCheckout, onAssignEvent, onEventCheckIn, onSegmentAction, onAddSegmentToBill,
}: {
  rooms: Room[];
  categories: RoomCategory[];
  grouping: "category" | "floor";
  occupiedRoomIds: Set<string>;
  pendingFoodByRoom: Map<string, PendingFood>;
  occInfoByRoom: Map<string, OccInfo>;
  eventBlockByRoom: Map<string, RoomEventInfo>;
  segmentMode: "rooms" | "food" | "laundry";
  segmentPendingByRoom: Map<string, { amount: number; count: number; bills: Array<{ id: string; bill_number: string; amount: number }> }>;
  onPick: (r: Room) => void;
  onPickFood: (r: Room) => void;
  onCheckout: (bookingId: string) => void;
  onAssignEvent: (blk: EventBlockRecord) => void;
  onEventCheckIn: (blk: EventBlockRecord) => void;
  onSegmentAction: (r: Room, action: "view_kot" | "view_invoice") => void;
  onAddSegmentToBill: (bookingId: string, segment: "food" | "laundry") => void;
}) {
  // Memoize the group derivation so unrelated state changes on the dashboard
  // (modal toggles, form inputs, etc.) don't rebuild these arrays on every
  // render — the previous version ran the full group/sort every re-render.
  const ordered = useMemo(() => {
    let out: { name: string; rooms: Room[] }[] = [];
    if (grouping === "floor") {
      const byFloor = new Map<string, Room[]>();
      const unassigned: Room[] = [];
      rooms.forEach((r) => {
        const f = (r.floor ?? "").trim();
        if (!f) { unassigned.push(r); return; }
        const arr = byFloor.get(f) ?? [];
        arr.push(r);
        byFloor.set(f, arr);
      });
      out = Array.from(byFloor.keys())
        .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
        .map((f) => ({ name: `Floor ${f}`, rooms: byFloor.get(f) ?? [] }));
      if (unassigned.length > 0) out.push({ name: "No floor set", rooms: unassigned });
    } else {
      const byCat = new Map<string, Room[]>();
      const uncategorised: Room[] = [];
      rooms.forEach((r) => {
        if (!r.category_id) { uncategorised.push(r); return; }
        const arr = byCat.get(r.category_id) ?? [];
        arr.push(r);
        byCat.set(r.category_id, arr);
      });
      out = categories
        .map((c) => ({ name: c.name, rooms: byCat.get(c.id) ?? [] }))
        .filter((g) => g.rooms.length > 0);
      if (uncategorised.length > 0) out.push({ name: "Uncategorised", rooms: uncategorised });
    }
    return out;
  }, [rooms, categories, grouping]);

  // In segment mode, hide rooms that can't take a charge (vacant, dirty,
  // maintenance, blocked/event). Only in-house guests (occupied) qualify.
  const filteredGroups = useMemo(() => {
    if (segmentMode === "rooms") return ordered;
    return ordered
      .map((g) => ({
        name: g.name,
        rooms: g.rooms.filter((r) => occupiedRoomIds.has(r.id)),
      }))
      .filter((g) => g.rooms.length > 0);
  }, [ordered, segmentMode, occupiedRoomIds]);

  return (
    <div className="space-y-4">
      {segmentMode !== "rooms" && filteredGroups.length === 0 && (
        <div className="text-sm text-muted-foreground border rounded-md p-6 text-center">
          No occupied rooms — {segmentMode === "food" ? "food" : "laundry"} charges can only be punched against in-house guests.
          Use <span className="font-medium">Walk-in Sale</span> for counter sales.
        </div>
      )}
      {filteredGroups.map((g) => (
        <div key={g.name} className="space-y-2">
          <div className="pb-1.5 border-b border-border/60">
            <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
              {g.name} <span className="text-muted-foreground/60 font-normal">· {g.rooms.length}</span>
            </div>
          </div>
          <div className={segmentMode === "rooms" ? "room-status-grid grid gap-2 grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 w-full" : "grid gap-2 grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7 w-full"}>
            {g.rooms.map((r) => (
              segmentMode !== "rooms" ? (
                <SegmentRoomCard
                  key={r.id}
                  room={r}
                  category={g.name}
                  segment={segmentMode}
                  occ={occInfoByRoom.get(r.id) ?? null}
                  pending={segmentPendingByRoom.get(r.id) ?? null}
                  onPick={() => onPick(r)}
                  onViewKot={() => onSegmentAction(r, "view_kot")}
                  onViewInvoice={() => onSegmentAction(r, "view_invoice")}
                  onAddToBill={() => {
                    const occ = occInfoByRoom.get(r.id);
                    if (occ?.bookingId) onAddSegmentToBill(occ.bookingId, segmentMode as "food" | "laundry");
                  }}
                />
              ) : (
              <RoomCard
                key={r.id}
                room={r}
                category={g.name}
                isOccupied={occupiedRoomIds.has(r.id)}
                pendingFood={pendingFoodByRoom.get(r.id) ?? null}
                occ={occInfoByRoom.get(r.id) ?? null}
                eventInfo={eventBlockByRoom.get(r.id) ?? null}
                onPick={() => onPick(r)}
                onPickFood={() => onPickFood(r)}
                onCheckout={onCheckout}
                onAssignEvent={onAssignEvent}
                onEventCheckIn={onEventCheckIn}
              />
              )
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

// Segment tile — used when Food/Laundry tab is active. Displays the guest
// name and this segment's pending bill amount (₹0 = clean). Tapping opens
// the Punch Food/Laundry Charge dialog via the parent's onPick.
function SegmentRoomCard({
  room, category, segment, occ, pending, onPick, onViewKot, onViewInvoice, onAddToBill,
}: {
  room: Room;
  category: string;
  segment: "food" | "laundry";
  occ: OccInfo | null;
  pending: { amount: number; count: number; bills: Array<{ id: string; bill_number: string; amount: number }> } | null;
  onPick: () => void;
  onViewKot: () => void;
  onViewInvoice: () => void;
  onAddToBill: () => void;
}) {
  const amount = pending?.amount ?? 0;
  const hasPending = amount > 0.01;
  // Palette-driven (property overrides apply): amber = pending, Occupied green = clear.
  const c = roomStatusColor(hasPending ? "segment_pending" : "occupied");
  const label = segment === "food" ? "Food" : "Laundry";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <div
          role="button"
          tabIndex={0}
          className="relative transition cursor-pointer overflow-hidden flex flex-col text-left"
          style={{ backgroundColor: c.bg, color: c.fg, minHeight: 118, borderRadius: 10 }}
        >
      <div className="px-2 pt-1.5 pb-1 flex-1 min-h-0 min-w-0 flex flex-col">
        <div className="flex items-start justify-between gap-1.5 min-w-0">
          <span className="truncate" style={{ color: c.fg, fontSize: 20, fontWeight: 700, lineHeight: 1 }}>{room.room_number}</span>
          <span
            className="font-semibold uppercase tracking-wide rounded-full shrink-0"
            style={{ backgroundColor: c.btnBg, color: c.btnFg, fontSize: 10, padding: "2px 7px" }}
          >
            {label}
          </span>
        </div>
        <div className="truncate" style={{ color: c.fg, fontSize: 13, fontWeight: 700, marginTop: 2 }}>
          {occ?.guestName ?? "Guest"}
        </div>
        <div className="mt-auto pt-1">
          {hasPending ? (
            <>
              <div className="truncate" style={{ fontSize: 12, fontWeight: 700, color: c.fg }}>
                ₹{amount.toLocaleString("en-IN")} pending
              </div>
              <div className="truncate" style={{ fontSize: 10, color: c.fgMuted }}>
                {pending!.count} open bill{pending!.count > 1 ? "s" : ""} · tap to add more
              </div>
            </>
          ) : null}
        </div>
      </div>
        </div>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-48">
        <DropdownMenuItem onSelect={() => onViewKot()}>
          View {segment === "food" ? "KOT" : "Tickets"}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => onPick()}>
          New {segment === "food" ? "KOT" : "Ticket"}
        </DropdownMenuItem>
        {hasPending && (
          <DropdownMenuItem onSelect={() => onAddToBill()}>
            Add to Room Bill · ₹{amount.toLocaleString("en-IN")}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onSelect={() => onViewInvoice()}>
          View Invoice
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// === Solid-colour room tiles. The palette itself lives in one shared module
// (src/lib/roomStatusColors.ts) so the dashboard, housekeeping board and room
// detail page never drift apart.
const STATUS_META = ROOM_STATUS_COLORS;
// Read lazily — the palette object is mutated in place when a property has
// custom room-status colours, so snapshotting the hex here would go stale.
const eventBlockBg = () => ROOM_STATUS_COLORS.blocked.bg;
const eventInBg = () => ROOM_STATUS_COLORS.event_in.bg;

function tileKindExt(r: Room, isOccupied: boolean): keyof typeof STATUS_META {
  // Only treat as occupied when an actual active booking covers this room
  // for the selected date. The rooms.status flag can go stale (ghost tiles),
  // so we deliberately ignore it here — the self-heal in reload() will fix
  // the underlying row.
  if (isOccupied) return "occupied";
  if (r.status === "blocked") return "blocked";
  if (r.status === "maintenance" || r.housekeeping_status === "out_of_order") return "maintenance";
  if (r.housekeeping_status === "dirty") return "dirty";
  return "vacant";
}

function fmtShort(dateStr: string | null) {
  if (!dateStr) return "—";
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short" });
}

// Phase 34.2 — compact "02 Aug, 20:00" for room cards (24-hour). Time is
// optional; falls back to the date alone when the stay has no stored time.
function fmtTime24(t: string | null | undefined) {
  if (!t) return "";
  const [hStr, mStr] = t.split(":");
  const h = Number(hStr);
  if (isNaN(h)) return "";
  return `${String(h).padStart(2, "0")}:${(mStr ?? "00").padStart(2, "0")}`;
}

function fmtShortDT(dateStr: string | null, time?: string | null) {
  const d = fmtShort(dateStr);
  const t = fmtTime24(time);
  return t ? `${d}, ${t}` : d;
}

// React.memo with a data-only comparator: skip re-render when only the
// callback references changed (they're recreated inline every parent render).
// This is the room-grid re-render fix from Phase 2 — an unrelated dashboard
// state tick no longer re-renders all N tiles.
const RoomCard = memo(function RoomCard({
  room, category, isOccupied, pendingFood, occ, eventInfo, onPick, onPickFood, onCheckout, onAssignEvent, onEventCheckIn,
}: {
  room: Room;
  category: string;
  isOccupied: boolean;
  pendingFood: PendingFood | null;
  occ: OccInfo | null;
  eventInfo: RoomEventInfo | null;
  onPick: () => void;
  onPickFood: () => void;
  onCheckout: (bid: string) => void;
  onAssignEvent: (blk: EventBlockRecord) => void;
  onEventCheckIn: (blk: EventBlockRecord) => void;
}) {
  const isEventBlock = !!eventInfo && eventInfo.status === "blocked";
  const isEventCheckedIn = !!eventInfo && eventInfo.status === "checked_in";
  const baseKind = tileKindExt(room, isOccupied);
  const todayStr = todayISO();
  const isOverdue = baseKind === "occupied" && !!occ?.checkOut && occ.checkOut < todayStr;
  const kind = isOverdue ? "overdue" : baseKind;
  const meta = STATUS_META[kind];
  const hasFood = !!pendingFood && pendingFood.amount > 0;
  const baseBalance = occ?.balance ?? 0;
  const pending = baseBalance + (hasFood ? pendingFood!.amount : 0);
  const sharedRooms = occ?.roomCount ?? 1;

  if (isEventBlock || isEventCheckedIn) {
    const evBg = isEventCheckedIn ? eventInBg() : eventBlockBg();
    return (
      <div
        role={isEventCheckedIn ? "button" : undefined}
        tabIndex={isEventCheckedIn ? 0 : -1}
        onClick={isEventCheckedIn ? onPick : undefined}
        onKeyDown={isEventCheckedIn
          ? (e) => { if (e.key === "Enter" || e.key === " ") onPick(); }
          : undefined}
        className="relative transition cursor-pointer overflow-hidden flex flex-col"
        style={{ backgroundColor: evBg, color: "#ffffff", minHeight: 168, borderRadius: 10 }}
      >
        <div className="px-2 pt-1.5 pb-1 flex-1 min-h-0 min-w-0 flex flex-col">
          <div className="flex items-start justify-between gap-1.5 min-w-0">
            <span className="truncate" style={{ color: "#ffffff", fontSize: 20, fontWeight: 700, lineHeight: 1 }}>{room.room_number}</span>
          </div>
          <div className="truncate" style={{ color: "rgba(255,255,255,0.8)", fontSize: 13, fontStyle: "italic", fontWeight: 500, marginTop: 2 }}>
            — {eventInfo!.eventName} —
          </div>
          <div className="truncate" style={{ color: eventInfo!.guestName ? "#ffffff" : "rgba(255,255,255,0.75)", fontStyle: eventInfo!.guestName ? "normal" : "italic", fontSize: 14, fontWeight: eventInfo!.guestName ? 700 : 500 }}>
            {eventInfo!.guestName ?? "Guest Unassigned"}
          </div>
          <div className="truncate" style={{ color: "rgba(255,255,255,0.85)", fontSize: 11 }}>{fmtShort(eventInfo!.checkin)} → {fmtShort(eventInfo!.checkout)}</div>
          <div className="mt-auto pt-1 flex flex-wrap gap-1">
            {isEventBlock && !eventInfo!.guestName && (
              <button type="button"
                style={{ backgroundColor: "transparent", color: "#ffffff", border: "1px solid #ffffff", borderRadius: 4, padding: "3px 8px", fontSize: 11, fontWeight: 600 }}
                onClick={(e) => { e.stopPropagation(); onAssignEvent({
                  id: eventInfo!.blockId, event_booking_id: eventInfo!.eventBookingId,
                  event_name: eventInfo!.eventName, room_id: room.id,
                  room_number: room.room_number, room_category: category,
                  guest_name: null, guest_mobile: null,
                  checkin_date: eventInfo!.checkin, checkout_date: eventInfo!.checkout,
                  special_rate: null, status: "blocked", booking_id: null,
                } as EventBlockRecord); }}>Assign</button>
            )}
            {isEventBlock && (
              <button type="button"
                title={eventInfo!.guestName && eventInfo!.guestMobile ? "Check in this guest" : "Assign guest name & mobile"}
                style={{
                  backgroundColor: "#ffffff",
                  color: evBg,
                  cursor: "pointer",
                  borderRadius: 4, padding: "3px 8px", fontSize: 11, fontWeight: 600, border: "none",
                }}
                onClick={(e) => { e.stopPropagation(); onEventCheckIn({
                  id: eventInfo!.blockId, event_booking_id: eventInfo!.eventBookingId,
                  event_name: eventInfo!.eventName, room_id: room.id,
                  room_number: room.room_number, room_category: category,
                  guest_name: eventInfo!.guestName, guest_mobile: eventInfo!.guestMobile,
                  checkin_date: eventInfo!.checkin, checkout_date: eventInfo!.checkout,
                  special_rate: null, status: "blocked", booking_id: null,
                } as EventBlockRecord); }}>Check In</button>
            )}
            {isEventCheckedIn && eventInfo!.bookingId && (
              <button type="button"
                style={{ backgroundColor: "#ffffff", color: evBg, borderRadius: 4, padding: "3px 10px", fontSize: 11, fontWeight: 600, border: "none" }}
                onClick={(e) => { e.stopPropagation(); onCheckout(eventInfo!.bookingId); }}>Checkout</button>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (kind === "dirty") {
    return <NeedsCleaningRoomCard roomNumber={room.room_number} onPick={onPick} />;
  }

  if (kind === "maintenance") {
    return <MaintenanceRoomCard roomNumber={room.room_number} note={room.maintenance_note ?? null} onPick={onPick} />;
  }

  const isCompact = kind !== "occupied";
  const cardHeight = 118;
  const hintText =
    kind === "blocked"
      ? `🎉 ${eventInfo?.eventName ?? "Event"} — ${eventInfo?.guestName ?? "Unassigned"}`
    : null;
  const foodChip = hasFood && (kind === "occupied" || kind === "overdue") ? (
    <button
      type="button"
      onClick={(e) => { e.stopPropagation(); onPickFood(); }}
      className={`${kind === "occupied" ? "room-running-food min-w-0" : "absolute"} flex items-center gap-1 font-semibold`}
      style={{
        ...(kind === "overdue" ? { right: 6, bottom: 6 } : {}),
        backgroundColor: PENDING_FOOD_BADGE.bg, color: PENDING_FOOD_BADGE.fg,
        borderRadius: 999, padding: "2px 8px", fontSize: 10, border: "none",
      }}
      title={`${pendingFood!.count} pending KOT${pendingFood!.count === 1 ? "" : "s"}`}
    >
      <UtensilsCrossed className="h-3 w-3 shrink-0" />
      <span className="truncate">₹{pendingFood!.amount.toLocaleString("en-IN")}</span>
    </button>
  ) : null;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onPick}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") onPick(); }}
      className={`relative transition cursor-pointer overflow-hidden flex flex-col ${kind === "vacant" ? "room-tile-vacant" : ""} ${kind === "occupied" ? "room-tile-running" : ""}`}
      style={{ ...(kind !== "vacant" ? { backgroundColor: meta.bg, border: `1px solid ${meta.border}` } : {}), color: meta.fg, minHeight: 168, borderRadius: 10 }}
    >
      <div className={kind === "occupied" ? "room-running-content flex-1 min-h-0 min-w-0 flex flex-col" : "px-2 pt-1.5 pb-1 flex-1 min-h-0 min-w-0 flex flex-col"}>
        <div className={kind === "occupied" ? "room-running-header flex items-start justify-between gap-1.5 min-w-0" : "flex items-start justify-between gap-1.5 min-w-0"}>
          <span className={kind === "occupied" ? "shrink-0" : "truncate"} style={{ color: meta.fg, fontSize: kind === "occupied" ? 22 : 20, fontWeight: 700, lineHeight: 1 }}>{room.room_number}</span>
          {kind === "occupied" && foodChip}
        </div>

        {(kind === "occupied" || kind === "overdue") && occ && (
          <>
            <div className="truncate" style={{ color: meta.fg, fontSize: kind === "occupied" ? 16 : 13, fontWeight: kind === "occupied" ? 600 : 700, marginTop: kind === "occupied" ? 0 : 2 }}>
              {occ.guestName ?? "Guest"}
            </div>
            {kind === "overdue" ? (
              <div className="min-w-0" style={{ color: meta.fgMuted, fontSize: 11, fontWeight: 600 }}>
                <div className="truncate">{fmtShortDT(occ.checkIn, occ.checkInTime)} →</div>
                <div className="truncate">Due: {fmtShortDT(occ.checkOut, occ.checkOutTime)} → ⚠️</div>
              </div>
            ) : (
              <div className="room-tile-dates min-w-0" style={{ color: meta.fgMuted }}>
                <div>{fmtShortDT(occ.checkIn, occ.checkInTime)} →</div>
                <div>{fmtShortDT(occ.checkOut, occ.checkOutTime)}</div>
              </div>
            )}
            <div className={kind === "occupied" ? "room-running-balance mt-auto" : ""}>
            <div className="truncate" style={{ fontSize: kind === "occupied" ? 16 : 12, fontWeight: 700, color: pending > 0 ? "#DC2626" : meta.fgMuted }}>
              {pending > 0 ? `₹${pending.toLocaleString("en-IN")} pending` : "Balance ₹0"}
            </div>
            {pending > 0 && sharedRooms > 1 && (
              <div className="truncate" style={{ color: meta.fgMuted, fontSize: 10 }}>
                shared across {sharedRooms} rooms
              </div>
            )}
            </div>
            {kind === "overdue" && (
              <div className="mt-auto pt-1">
                <button type="button" style={{ backgroundColor: meta.btnBg, color: meta.btnFg, borderRadius: 4, padding: "3px 10px", fontSize: 11, fontWeight: 700, border: "none" }}
                  onClick={(e) => { e.stopPropagation(); onCheckout(occ.bookingId); }}>Checkout Now</button>
              </div>
            )}
          </>
        )}

        {hintText && (
          <div className="mt-auto line-clamp-2 break-words" title={hintText} style={{ color: meta.fgMuted, fontSize: 11 }}>
            {hintText}
          </div>
        )}
      </div>

      {kind === "overdue" && foodChip}
    </div>
  );
});

function Kpi({ label, value, icon: Icon, iconClassName }: { label: string; value: number | string; icon: any; iconClassName?: string }) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">{label}</CardTitle>
        <Icon className={`h-4 w-4 ${iconClassName ?? "text-muted-foreground"}`} />
      </CardHeader>
      <CardContent><div className="text-2xl font-semibold">{value}</div></CardContent>
    </Card>
  );
}

function LegendDot({ className, style, label }: { className?: string; style?: React.CSSProperties; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={`h-2.5 w-2.5 rounded-full ${className ?? ""}`} style={style} />
      {label}
    </span>
  );
}

function tileKind(r: Room, isOccupied: boolean): TileKind {
  if (isOccupied) return "occupied";
  if (r.status === "maintenance" || r.housekeeping_status === "out_of_order") return "maintenance";
  if (r.housekeeping_status === "dirty") return "dirty";
  return "vacant";
}

function roomTileStyle(r: Room, isOccupied: boolean): { bg: string; label: string } {
  const c = ROOM_STATUS_COLORS[tileKind(r, isOccupied) as keyof typeof ROOM_STATUS_COLORS] ?? ROOM_STATUS_COLORS.vacant;
  return { bg: c.bg, label: c.label };
}

function RoomStatusModal({
  room, kind, bookingId, staff, onClose, onChanged, onOpenBooking, onNewBooking, onCheckout, onAddExtraBed, onCollectAdvance,
}: {
  room: Room | null;
  kind: TileKind | null;
  bookingId: string | null;
  staff: StaffOpt[];
  onClose: () => void;
  onChanged: () => Promise<void>;
  onOpenBooking: (bookingId: string) => void;
  onNewBooking: () => void;
  onCheckout: (bookingId: string) => void;
  onAddExtraBed: (bookingId: string) => void;
  onCollectAdvance: (bookingId: string) => void;
}) {
  const [staffId, setStaffId] = useState<string>("");
  const [notes, setNotes] = useState<string>("");
  const [maintNote, setMaintNote] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const { can } = usePermissions();
  const canEditBooking = can("bookings", "edit") || can("bookings", "create");
  const showExtraBed = !!bookingId && canEditBooking;

  useEffect(() => {
    setStaffId("");
    setNotes("");
    setMaintNote(room?.maintenance_note ?? "");
  }, [room?.id, room?.maintenance_note]);

  if (!room || !kind) return null;

  const update = async (
    patch: Partial<Pick<Room, "status" | "housekeeping_status" | "maintenance_note">>,
    log: null | { task_type: "cleaning" | "maintenance" },
    successLabel: string,
  ) => {
    setBusy(true);
    try {
      const { error } = await supabase.from("rooms").update(patch).eq("id", room.id);
      if (error) throw error;
      if (log) {
        const { data: rRow, error: __qe5 } = await supabase.from("rooms").select("property_id").eq("id", room.id).maybeSingle();
        if (__qe5) reportQueryError("rooms", __qe5);
        const propertyId = (rRow as any)?.property_id;
        if (propertyId) {
          const { error: __hkErr } = await supabase.from("housekeeping_tasks").insert({
            property_id: propertyId,
            room_id: room.id,
            task_type: log.task_type,
            status: "done",
            assigned_to: staffId || null,
            notes: notes || null,
            completed_at: new Date().toISOString(),
          } as any);
          // Never swallow this: a failed insert means the cleaning history is
          // silently lost even though the room status changed.
          if (__hkErr) throw __hkErr;

        }
      }
      toast.success(`Room ${room.room_number} ${successLabel}`);
      try {
        const { data: rRow, error: __qe6 } = await supabase.from("rooms").select("property_id").eq("id", room.id).maybeSingle();
        if (__qe6) reportQueryError("rooms", __qe6);
        const propertyId = (rRow as any)?.property_id;
        if (propertyId) {
          const { data: { user } } = await supabase.auth.getUser();
          logActivity({
            property_id: propertyId,
            user_id: user?.id ?? "",
            user_name: userDisplayName(user as any),
            ...ACTIVITY.ROOM_STATUS_CHANGED,
            reference_id: room.id,
            reference_label: `Room ${room.room_number} → ${successLabel}`,
            details: { patch },
          });
        }
      } catch { /* ignore */ }
      await onChanged();
      onClose();
    } catch (e: any) {
      toastError(e, "Failed to update room");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={!!room} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Room {room.room_number}</DialogTitle>
          <DialogDescription>
            Current: <span className="font-medium capitalize">{kind}</span>
          </DialogDescription>
        </DialogHeader>

        {kind === "vacant" && (
          <div className="grid gap-2">
            <div className="grid gap-1.5">
              <Label>Maintenance reason (shows on dashboard card)</Label>
              <Textarea rows={2} value={maintNote} maxLength={200}
                onChange={(e) => setMaintNote(e.target.value)}
                placeholder="e.g. AC not cooling — technician called" />
            </div>
            <Button variant="outline" disabled={busy}
              onClick={() => update({ status: "vacant", housekeeping_status: "dirty" }, null, "marked as Dirty")}>
              Mark as Dirty
            </Button>
            <Button variant="outline" disabled={busy}
              onClick={() => update(
                { status: "maintenance", housekeeping_status: "dirty", maintenance_note: maintNote.trim() || null },
                null, "marked as Maintenance",
              )}>
              Mark as Maintenance
            </Button>
            <Button disabled={busy} onClick={onNewBooking}>New Booking</Button>
          </div>
        )}

        {kind === "occupied" && (
          <div className="grid gap-2">
            <Button disabled={!bookingId} onClick={() => bookingId && onCheckout(bookingId)}>Checkout</Button>
            <Button variant="outline" disabled={!bookingId} onClick={() => bookingId && onOpenBooking(bookingId)}>View Booking</Button>
            <Button variant="outline" disabled={!bookingId}
              onClick={() => bookingId && onOpenBooking(bookingId)}>Room Shift</Button>
            <Button variant="outline" disabled={!bookingId}
              onClick={() => bookingId && onCollectAdvance(bookingId)}>
              <Receipt className="h-4 w-4 mr-2" /> Collect Advance Payment
            </Button>
            {showExtraBed && (
              <Button variant="outline" onClick={() => bookingId && onAddExtraBed(bookingId)}>
                <BedDouble className="h-4 w-4 mr-2" /> Add Charges
              </Button>
            )}
          </div>
        )}

        {(kind === "dirty" || kind === "maintenance") && (
          <div className="grid gap-3">
            <div className="grid gap-1.5">
              <Label>{kind === "dirty" ? "Cleaned by" : "Maintenance resolved by"}</Label>
              <SearchableSelect
                value={staffId}
                onChange={setStaffId}
                placeholder="Select staff (optional)"
                searchPlaceholder="Search staff…"
                options={staff.map((s) => ({ value: s.id, label: s.name }))}
              />
            </div>
            <div className="grid gap-1.5">
              <Label>{kind === "dirty" ? "Cleaning notes" : "Resolution notes"}</Label>
              <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional" />
            </div>
            <div className="grid gap-1.5">
              <Label>Maintenance reason (shows on dashboard card)</Label>
              <Textarea rows={2} value={maintNote} maxLength={200}
                onChange={(e) => setMaintNote(e.target.value)}
                placeholder="e.g. AC not cooling — technician called" />
            </div>
            <div className="grid gap-2">
              {kind === "maintenance" && (
                <Button variant="secondary" disabled={busy}
                  onClick={() => update(
                    { maintenance_note: maintNote.trim() || null },
                    null, "maintenance reason saved",
                  )}>
                  Save reason
                </Button>
              )}
              <Button disabled={busy}
                onClick={() => update(
                  { status: "vacant", housekeeping_status: "clean", maintenance_note: null },
                  { task_type: kind === "dirty" ? "cleaning" : "maintenance" },
                  "marked as Vacant",
                )}>
                Mark as Clean (Vacant)
              </Button>
              {kind === "dirty" ? (
                <Button variant="outline" disabled={busy}
                  onClick={() => update(
                    { status: "maintenance", maintenance_note: maintNote.trim() || null },
                    null, "marked as Maintenance",
                  )}>
                  Mark as Maintenance
                </Button>
              ) : (
                <Button variant="outline" disabled={busy}
                  onClick={() => update(
                    { status: "vacant", housekeeping_status: "dirty", maintenance_note: null },
                    null, "marked as Dirty",
                  )}>
                  Mark as Dirty
                </Button>
              )}
            </div>
          </div>
        )}

        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Close</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ScheduleCard({
  title, rows, actionLabel, emptyText, showBalance,
}: {
  title: string;
  rows: ScheduleRow[];
  actionLabel: string;
  emptyText: string;
  showBalance: boolean;
}) {
  return (
    <Card>
      <CardHeader className="pb-3"><CardTitle className="text-base">{title}</CardTitle></CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <div className="text-sm text-muted-foreground">{emptyText}</div>
        ) : (
          <ul className="divide-y">
            {rows.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 gap-2 py-2.5">
                <div className="min-w-0">
                  <div className="text-sm font-medium truncate">{r.guest_name ?? "Guest"}</div>
                  <div className="text-xs text-muted-foreground">
                    Room {r.room_numbers} · {r.booking_number}
                    {showBalance && (
                      <> · Balance ₹{r.balance_amount.toLocaleString("en-IN")}</>
                    )}
                  </div>
                </div>
                <Button asChild size="sm" variant="outline">
                  <Link to="/front-desk/booking/$id" params={{ id: r.id }}>{actionLabel}</Link>
                </Button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function BulkCheckinDialog({
  event, propertyId, userId, onClose, onDone,
}: {
  event: EventBlockSummary | null;
  propertyId: string | null;
  userId: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (event) setSelected(new Set(event.blocks.filter((b) => b.status === "blocked").map((b) => b.id)));
  }, [event]);
  if (!event) return null;
  const blocked = event.blocks.filter((b) => b.status === "blocked");
  const allSelected = blocked.every((b) => selected.has(b.id));
  const toggle = (id: string) => {
    setSelected((prev) => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });
  };
  const confirm = async () => {
    if (!propertyId) return;
    setBusy(true);
    try {
      let n = 0;
      for (const b of blocked) {
        if (!selected.has(b.id)) continue;
        await checkInBlock({ propertyId, block: b, userId });
        n++;
      }
      try {
        const { data: { user } } = await supabase.auth.getUser();
        logActivity({
          property_id: propertyId, user_id: user?.id ?? "",
          user_name: userDisplayName(user as any),
          action_type: "BULK_CHECKIN", module: "Front Desk",
          reference_id: event.event_booking_id,
          reference_label: event.event_name,
          details: { event_name: event.event_name, rooms_count: n },
        });
      } catch { /* ignore */ }
      toast.success(`${n} rooms checked in for ${event.event_name}`);
      onDone();
    } catch (e: any) {
      toastError(e, "Failed");
    } finally { setBusy(false); }
  };
  return (
    <Dialog open={!!event} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader><DialogTitle>Bulk Check-in — {event.event_name}</DialogTitle></DialogHeader>
        <div className="space-y-2 max-h-[50dvh] overflow-y-auto">
          <label className="flex items-center gap-2 text-sm font-medium">
            <Checkbox checked={allSelected}
              onCheckedChange={(c) => setSelected(c ? new Set(blocked.map((b) => b.id)) : new Set())} />
            Select All
          </label>
          {blocked.map((b) => (
            <label key={b.id} className="flex items-center gap-2 text-sm border-t py-2">
              <Checkbox checked={selected.has(b.id)} onCheckedChange={() => toggle(b.id)} />
              <span className="flex-1">
                Room {b.room_number} · {b.guest_name ?? <span className="italic text-muted-foreground">Unassigned</span>}
              </span>
              <span className="text-xs text-muted-foreground">{b.checkin_date} → {b.checkout_date}</span>
            </label>
          ))}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={busy || selected.size === 0} onClick={confirm}>
            {busy ? "Checking in…" : `Confirm Bulk Check-in (${selected.size})`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function BulkCheckoutDialog({
  event, onClose, onStart,
}: {
  event: EventBlockSummary | null;
  onClose: () => void;
  /** Hands the selected bookings to the parent, which runs the standard CheckoutDialog one room at a time. */
  onStart: (bookingIds: string[]) => void;
}) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (event) setSelected(new Set(event.blocks.filter((b) => b.status === "checked_in").map((b) => b.id)));
  }, [event]);
  if (!event) return null;
  const checked = event.blocks.filter((b) => b.status === "checked_in");
  const toggle = (id: string) => {
    setSelected((prev) => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });
  };
  const confirm = () => {
    const ids = checked
      .filter((b) => selected.has(b.id))
      .map((b) => b.booking_id)
      .filter((v): v is string => !!v);
    if (ids.length === 0) {
      return toast.error("Selected rooms have no active booking to check out");
    }
    onStart(ids);
  };
  return (
    <Dialog open={!!event} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader><DialogTitle>Bulk Checkout — {event.event_name}</DialogTitle></DialogHeader>
        <div className="space-y-2 max-h-[50dvh] overflow-y-auto">
          {checked.map((b) => (
            <label key={b.id} className="flex items-center gap-2 text-sm border-t py-2">
              <Checkbox checked={selected.has(b.id)} onCheckedChange={() => toggle(b.id)} />
              <span className="flex-1">
                Room {b.room_number} · {b.guest_name ?? <span className="italic text-muted-foreground">Unassigned</span>}
              </span>
            </label>
          ))}
        </div>
        <div className="text-xs text-muted-foreground border-t pt-2">
          Each room opens in the standard Checkout screen one after another — same balance check, payment collection and bill as a normal checkout.
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={selected.size === 0} onClick={confirm}>
            {`Start Checkout (${selected.size})`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function AssignGuestDialog({
  block, propertyId, userId, onClose, onDone,
}: {
  block: EventBlockRecord | null;
  propertyId: string | null;
  userId: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const [name, setName] = useState("");
  const [mobile, setMobile] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { setName(block?.guest_name ?? ""); setMobile(block?.guest_mobile ?? ""); }, [block?.id]);
  if (!block) return null;
  const saveOnly = async () => {
    setBusy(true);
    const { error } = await supabase.from("event_room_blocks").update({
      guest_name: name.trim() || null, guest_mobile: mobile.trim() || null,
    } as any).eq("id", block.id);
    setBusy(false);
    if (error) return toastError(error);
    toast.success("Guest assigned");
    onDone();
  };
  const saveAndCheckIn = async () => {
    if (!propertyId || !userId) return toast.error("Missing property or user");
    if (!name.trim() || !mobile.trim()) return toast.error("Name and mobile required");
    setBusy(true);
    const { error: upErr } = await supabase.from("event_room_blocks").update({
      guest_name: name.trim(), guest_mobile: mobile.trim(),
    } as any).eq("id", block.id);
    if (upErr) { setBusy(false); return toastError(upErr); }
    try {
      await checkInBlock({
        propertyId,
        block: { ...block, guest_name: name.trim(), guest_mobile: mobile.trim() },
        userId,
      });
      toast.success(`Room ${block.room_number} checked in`);
      onDone();
    } catch (e: any) {
      toastError(e, "Check-in failed");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={!!block} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle>Assign guest — Room {block.room_number}</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div><Label className="text-xs">Guest name</Label><Input autoPersonName value={name} onChange={(e) => setName(e.target.value)} /></div>
          <div><Label className="text-xs">Mobile</Label><Input value={mobile} onChange={(e) => setMobile(e.target.value)} /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button variant="secondary" disabled={busy} onClick={saveOnly}>{busy ? "Saving…" : "Save"}</Button>
          <Button disabled={busy} onClick={saveAndCheckIn}>{busy ? "Working…" : "Save & Check In"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
/**
 * Dine-in tables on the Food tab. Grouped by Area/Section when set — the same
 * way rooms group by Floor — otherwise a single flat grid.
 */
function TableGroups({
  tables,
  bills,
  onPick,
  onView,
  onViewInvoice,
  onSettle,
}: {
  tables: RestaurantTable[];
  bills: Map<string, TableBill>;
  onPick: (t: RestaurantTable) => void;
  onView: (t: RestaurantTable) => void;
  onViewInvoice: (t: RestaurantTable) => void;
  onSettle: (t: RestaurantTable) => void;

}) {
  const groups = new Map<string, RestaurantTable[]>();
  tables.forEach((t) => {
    const key = (t.area ?? "").trim() || "Tables";
    const list = groups.get(key) ?? [];
    list.push(t);
    groups.set(key, list);
  });

  const sinceLabel = (iso: string | null) => {
    if (!iso) return null;
    const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
    return mins < 60 ? `${mins}m` : `${Math.floor(mins / 60)}h ${mins % 60}m`;
  };

  return (
    <div className="mt-6 space-y-4 border-t pt-4">
      <div className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Tables</div>
      {Array.from(groups.entries()).map(([area, list]) => (
        <section key={area}>
          <div className="mb-2 text-xs font-medium text-muted-foreground">{area}</div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
            {list.map((t) => {
              const bill = bills.get(t.id);
              const tone = bill ? ROOM_STATUS_COLORS.occupied : ROOM_STATUS_COLORS.vacant;
              const body = (
                <div
                  className="relative transition cursor-pointer overflow-hidden flex flex-col text-left"
                  style={{ backgroundColor: tone.bg, borderColor: tone.border ?? undefined, color: tone.fg, minHeight: 118, borderRadius: 10, border: tone.border ? `1px solid ${tone.border}` : undefined }}
                >
                  <div className="px-2 pt-1.5 pb-1 flex-1 min-h-0 min-w-0 flex flex-col">
                    <div className="flex items-start justify-between gap-1.5 min-w-0">
                      <span className="truncate" style={{ color: tone.fg, fontSize: 20, fontWeight: 700, lineHeight: 1 }}>{t.name}</span>
                      {t.capacity ? <span className="text-[10px] opacity-70">{t.capacity} seats</span> : null}
                    </div>
                    <div className="truncate" style={{ color: tone.fg, fontSize: 13, fontWeight: 700, marginTop: 2 }}>
                      {bill ? "Occupied" : "Vacant"}
                    </div>
                    {bill ? (
                      <div className="mt-auto pt-1 space-y-0.5 text-[11px]">
                        {bill.guest_name && <div className="truncate">{bill.guest_name}</div>}
                        <div className="font-medium">₹{Number(bill.amount || 0).toLocaleString()}</div>
                        {sinceLabel(bill.since) && <div className="opacity-70">{sinceLabel(bill.since)} ago</div>}
                      </div>
                    ) : (
                      <div className="mt-auto pt-1 text-[11px] opacity-80">Tap to start order</div>
                    )}
                  </div>
                </div>
              );
              // Vacant table — directly open the Punch dialog (same as a vacant
              // room in food mode). No menu needed; there's nothing to view yet.
              if (!bill) {
                return (
                  <div key={t.id} role="button" tabIndex={0} onClick={() => onPick(t)}
                    onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") onPick(t); }}>
                    {body}
                  </div>
                );
              }
              // Occupied table — View KOT / New KOT / Settle & free / View Invoice.
              return (
                <DropdownMenu key={t.id}>
                  <DropdownMenuTrigger asChild>
                    {body}
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="w-48">
                    <DropdownMenuItem onSelect={() => onView(t)}>
                      View KOT
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => onPick(t)}>
                      New KOT
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => onSettle(t)}>
                      Print bill &amp; settle
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => onViewInvoice(t)}>
                      View Invoice
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              );

            })}
          </div>
        </section>
      ))}
    </div>
  );
}
