import type { SupabaseClient } from "@supabase/supabase-js";
import { expandRoomNights } from "./billing";

export interface SplitCharge {
  id: string; charge_type: string; description: string;
  qty: number; rate: number; amount: number;
  gst_rate: number; gst_amount: number;
  hsn_code?: string | null;
  source_table?: string | null; source_id?: string | null;
  /** Ref of the segment (food/laundry) bill this charge came from — must be
   *  carried onto split copies, otherwise the folio print can no longer
   *  consolidate the items into one "Food Bill (Ref: …)" line. */
  segment_bill_ref?: string | null;
  charged_on?: string | null;
  discount_type?: "percent" | "amount" | null;
  discount_value?: number | null;
  discount_amount?: number | null;
}


function round2(n: number) { return Math.round(Number(n || 0) * 100) / 100; }

/** One calculation for both the displayed choices and the fresh split payload. */
export function buildSplitUnits(charges: SplitCharge[]) {
    const list: { id: string; label: string; kind: string; amount: number; members: SplitCharge[] }[] = [];
    const groupAt = new Map<string, number>();
    for (const c of charges) {
      const nights = Math.round(Number(c.qty ?? 0));
      if (c.charge_type === "room" && nights > 1) {
        const parts = expandRoomNights([c as any]) as any[];
        parts.forEach((p, i) => {
          const day = String(p.charged_on ?? "").slice(0, 10);
          list.push({
            id: String(p.id ?? `${c.id}:n${i}`),
            label: `${p.description}${day ? ` — ${day.split("-").reverse().join("/")}` : ` — Night ${i + 1}`}`,
            kind: "room (night)",
            amount: Number(p.amount ?? 0),
            members: [{ ...(c as any), ...p, id: String(p.id ?? `${c.id}:n${i}`) } as SplitCharge],
          });
        });
        continue;
      }
      const ref = (c.segment_bill_ref ?? "").trim();
      if (c.charge_type === "food" && ref) {
        const key = `food::${ref}`;
        const at = groupAt.get(key);
        if (at === undefined) {
          groupAt.set(key, list.length);
          list.push({
            id: `seg:${key}`,
            label: `Food Bill ${ref}`,
            kind: "food",
            amount: Number(c.amount ?? 0),
            members: [c],
          });
        } else {
          const row = list[at]!;
          row.amount = round2(row.amount + Number(c.amount ?? 0));
          row.members.push(c);
        }
        continue;
      }
      list.push({
        id: c.id,
        label: c.description,
        kind: c.charge_type,
        amount: Number(c.amount ?? 0),
        members: [c],
      });
    }
    return list;
}

export function assignSplitCharges(charges: SplitCharge[], assign: Record<string, number>, billCount: number) {
  const buckets: SplitCharge[][] = Array.from({ length: billCount }, () => []);
  for (const unit of buildSplitUnits(charges)) {
    const index = Math.min(Math.max(0, assign[unit.id] ?? (unit.kind === "food" ? 1 : 0)), billCount - 1);
    buckets[index]!.push(...unit.members);
  }
  return buckets;
}

/** Preserve the existing one-rupee conservation tolerance. */
export function splitCoverageError(charges: SplitCharge[], bills: SplitCharge[][]): string | null {
  const originalSum = charges.reduce((sum, c) => sum + (Number(c.amount) || 0), 0);
  const assignedSum = bills.flat().reduce((sum, c) => sum + (Number(c.amount) || 0), 0);
  return Math.abs(assignedSum - originalSum) > 1
    ? `The new bills add up to ₹${assignedSum.toFixed(2)} but the original bill is ₹${originalSum.toFixed(2)}. Some charge lines are missing — refresh the bill and try again.`
    : null;
}

/** Never fall back to cached lines when a confirmation-time read fails. */
export async function readFreshSplitSnapshot(client: Pick<SupabaseClient, "from">, folioId: string) {
  const charges: SplitCharge[] = [];
  // Continue until empty, even if the service returns fewer rows than requested.
  for (let offset = 0; ; ) {
    const { data, error } = await client.from("folio_charges").select("*")
      .eq("folio_id", folioId).or("is_wiped.is.null,is_wiped.eq.false")
      .order("charged_on", { ascending: true }).order("created_at", { ascending: true })
      .order("id", { ascending: true }).range(offset, offset + 999);
    if (error) throw error;
    const rows = (data ?? []) as SplitCharge[];
    if (!rows.length) break;
    charges.push(...rows);
    offset += rows.length;
  }
  const { data: folio, error } = await client.from("folios").select("*").eq("id", folioId).single();
  if (error) throw error;
  if (!folio || folio.is_deleted || ["void", "refunded"].includes(folio.status)) {
    throw new Error("This bill is no longer available to split. Refresh the bill and try again.");
  }
  return { charges, folio };
}
