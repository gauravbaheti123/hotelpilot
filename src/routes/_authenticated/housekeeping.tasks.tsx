import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState, useRef } from "react";
import { AppShell } from "@/components/AppShell";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { readListPage, listSearchOr, listSearchPattern } from "@/lib/listPage";
import { ListPagination } from "@/components/ListPagination";
import { useCurrentProperty } from "@/hooks/use-property";
import { EmptyPropertyState } from "@/components/EmptyPropertyState";
import { toast } from "sonner";
import {
  TASK_STATUSES, TASK_STATUS_TONE, PRIORITY_TONE,
  type TaskStatus,
} from "@/lib/housekeeping";
import { Link } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { logActivity, userDisplayName } from "@/lib/activityLog";
import { useAuth } from "@/hooks/use-auth";

import { RequirePermission } from "@/components/RequirePermission";
import { useRegisterRefresh } from "@/components/PullToRefresh";
import { toastError } from "@/lib/errorMessage";
export const Route = createFileRoute("/_authenticated/housekeeping/tasks")({
  head: () => ({ meta: [{ title: "Housekeeping Tasks — HotelPilot" }, { name: "description", content: "Search and manage housekeeping tasks." }, { property: "og:title", content: "Housekeeping Tasks — HotelPilot" }, { property: "og:description", content: "Search and manage tasks." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  validateSearch: (search: Record<string, unknown>): { q?: string; status?: string; page?: number } => ({
    q: typeof search["q"] === "string" ? search["q"] : undefined,
    status: typeof search["status"] === "string" ? search["status"] : undefined,
    page: Number.isFinite(Number(search["page"])) ? Math.max(1, Math.floor(Number(search["page"]))) : undefined,
  }),
  component: () => (<RequirePermission module="tasks"><TasksPage /></RequirePermission>),
});

interface TaskRow {
  id: string; task_type: string; status: string; priority: string;
  due_date: string | null; notes: string | null; created_at: string;
  rooms: { room_number: string; floor: string | null } | null;
  staff: { name: string } | null;
}

function TasksPage() {
  const { currentId: propertyId } = useCurrentProperty();
  const { user } = useAuth();
  const [rows, setRows] = useState<TaskRow[]>([]);
  const params = Route.useSearch();
  const navigate = Route.useNavigate();
  const page = params.page ?? 1;
  const status = params.status === "all" || TASK_STATUSES.includes(params.status as TaskStatus) ? params.status! : "pending";
  const queryText = params.q ?? "";
  const [q, setQ] = useState(queryText);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const requestVersion = useRef(0);
  const setStatus = (value: string) => { void navigate({ search: (prev) => ({ ...prev, status: value, page: 1 }) }); };
  useEffect(() => { setQ(queryText); }, [queryText]);
  useEffect(() => {
    if (q.trim() === queryText) return;
    const timer = setTimeout(() => { void navigate({ search: (prev) => ({ ...prev, q: q.trim(), page: 1 }), replace: true }); }, 300);
    return () => clearTimeout(timer);
  }, [q, queryText, navigate]);

  const load = useCallback(async () => {
    if (!propertyId) return;
    const version = ++requestVersion.current;
    setLoading(true);
    try {
      const roomIds: string[] = [];
      if (queryText) {
        for (let offset = 0; ; ) {
          const result = await supabase.from("rooms").select("id", { count: "exact" }).eq("property_id", propertyId)
            .ilike("room_number", listSearchPattern(queryText)).order("id").range(offset, offset + 999);
          if (result.error) throw result.error;
          if (result.count === null) throw new Error("Could not count matching rooms");
          const batch = result.data ?? [];
          roomIds.push(...batch.map((room) => room.id)); offset += batch.length;
          if (!batch.length || offset >= result.count) break;
        }
      }
      const result = await readListPage<TaskRow>(page, (from, to) => {
        const select: string = "id,task_type,status,priority,due_date,notes,created_at,rooms(room_number,floor),staff(name)";
        let query = supabase.from("housekeeping_tasks").select(select, { count: "exact" }).eq("property_id", propertyId);
        if (status !== "all") query = query.eq("status", status);
        if (queryText) query = query.or(listSearchOr(["notes", "task_type"], queryText) + (roomIds.length ? `,room_id.in.(${roomIds.join(",")})` : ""));
        return query.order("priority", { ascending: false }).order("created_at", { ascending: false }).order("id", { ascending: false }).range(from, to).returns<TaskRow[]>();
      });
      if (version !== requestVersion.current) return;
      setRows(result.rows); setTotal(result.total);
      const lastPage = Math.max(1, Math.ceil(result.total / 50));
      if (page > lastPage) void navigate({ search: (prev) => ({ ...prev, page: lastPage }), replace: true });
    } catch (error) {
      if (version !== requestVersion.current) return;
      setRows([]); setTotal(0); toastError(error, "Could not load housekeeping tasks");
    } finally { if (version === requestVersion.current) setLoading(false); }
  }, [propertyId, status, page, queryText]);

  useEffect(() => { void load(); return () => { requestVersion.current++; }; }, [load]);

  // Pull-to-refresh (native shell only).
  useRegisterRefresh(load);

  const filtered = rows;

  async function setStatusOf(id: string, next: TaskStatus) {
    const prev = rows.find((r) => r.id === id);
    const patch: {
      status: TaskStatus;
      completed_at?: string | null;
      completed_by?: string | null;
    } = { status: next };
    if (next === "done") {
      patch.completed_at = new Date().toISOString();
      const { data } = await supabase.auth.getUser();
      patch.completed_by = data.user?.id ?? null;
    }
    const { error } = await supabase.from("housekeeping_tasks").update(patch).eq("id", id);
    if (error) toastError(error);
    else {
      toast.success("Updated");
      if (propertyId && user && prev) {
        logActivity({
          property_id: propertyId,
          user_id: user.id,
          user_name: userDisplayName(user as never),
          action_type: "HK_TASK_UPDATED",
          module: "Housekeeping",
          reference_id: id,
          reference_label: prev.rooms?.room_number ? `Room ${prev.rooms.room_number}` : prev.task_type,
          details: {
            task_id: id,
            room_id: (prev as unknown as { room_id?: string | null }).room_id ?? null,
            old_status: prev.status,
            new_status: next,
          },
        });
      }
      load();
    }
  }

  if (!propertyId) return <AppShell title="Tasks"><EmptyPropertyState /></AppShell>;

  return (
    <AppShell title="Housekeeping Tasks">
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <Input placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-xs" />
        <Select value={status} onValueChange={(v) => setStatus(v as TaskStatus | "all")}>
          <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            {TASK_STATUSES.map((s) => <SelectItem key={s} value={s}>{s.replace("_", " ")}</SelectItem>)}
          </SelectContent>
        </Select>
        <div className="ml-auto">
          <Button asChild><Link to="/housekeeping/new"><Plus className="h-4 w-4 mr-1" />New task</Link></Button>
        </div>
      </div>

      <Card><CardContent className="p-0 divide-y">
        {loading && <p className="p-4 text-sm text-muted-foreground">Loading…</p>}
        {!loading && filtered.length === 0 && <p className="p-4 text-sm text-muted-foreground">No tasks.</p>}
        {filtered.map((r) => (
          <div key={r.id} className="flex items-start gap-3 px-4 py-3">
            <div className="flex-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <div className="font-medium text-sm">
                  {r.rooms ? `Room ${r.rooms.room_number}` : "—"} · {r.task_type}
                </div>
                <Badge variant="outline" className={`${TASK_STATUS_TONE[r.status]} text-[10px]`}>{r.status.replace("_", " ")}</Badge>
                <Badge variant="outline" className={`${PRIORITY_TONE[r.priority]} text-[10px]`}>{r.priority}</Badge>
              </div>
              <div className="text-xs text-muted-foreground mt-0.5 truncate">
                {r.due_date ? `Due ${r.due_date} · ` : ""}{r.staff?.name ? `Assigned ${r.staff.name} · ` : ""}{r.notes ?? ""}
              </div>
            </div>
            <div className="flex gap-1">
              {r.status !== "done" && (
                <>
                  {r.status === "pending" && (
                    <Button size="sm" variant="outline" onClick={() => setStatusOf(r.id, "in_progress")}>Start</Button>
                  )}
                  <Button size="sm" onClick={() => setStatusOf(r.id, "done")}>Done</Button>
                </>
              )}
            </div>
          </div>
        ))}
      </CardContent></Card>
      <ListPagination page={page} total={total} loading={loading || q.trim() !== queryText} noun="tasks"
        onPageChange={(next) => { void navigate({ search: (prev) => ({ ...prev, page: next }) }); }} />
    </AppShell>
  );
}