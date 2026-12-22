import { beforeEach, describe, expect, it, vi } from "vitest";

const { rpc, from, rows } = vi.hoisted(() => ({
  rpc: vi.fn(), from: vi.fn(), rows: { value: [] as Array<Record<string, unknown>> },
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc, from } }));
vi.mock("@/lib/billing", () => ({ recomputeFolio: vi.fn() }));
import { shiftRoomOp } from "@/lib/roomOps";

const params = {
  bookingId: "booking", propertyId: "hotel", bookingRoomId: "old-segment",
  fromRoomId: "303", toRoomId: "103", newRate: 3200, tariffChoice: "keep",
  reason: "Requested shift", actorId: "actor", transferKots: false,
};
beforeEach(() => {
  vi.clearAllMocks();
  rows.value = [{ id: "new-segment", booking_id: "booking", room_id: "103", status: "active" }];
  rpc.mockImplementation(async (name: string) => ({ data: name === "shift_room" ? "new-segment" : null, error: null }));
  from.mockImplementation((table: string) => {
    const chain: Record<string, unknown> = {};
    for (const method of ["select", "eq", "neq", "update"]) chain[method] = vi.fn(() => chain);
    chain["in"] = vi.fn(async () => ({ data: rows.value, error: null }));
    chain["maybeSingle"] = vi.fn(async () => ({ data: { room_number: "103" }, error: null }));
    chain["then"] = (resolve: (value: unknown) => unknown) => resolve({ data: table === "booking_rooms" ? rows.value : [], error: null });
    return chain;
  });
});

describe("room shift safeguards", () => {
  it("keeps the requested ₹3,200 rate and verifies the new Room 103 assignment", async () => {
    await expect(shiftRoomOp(params)).resolves.toEqual({ movedKots: 0, toRoomNumber: "103", bookingRoomId: "new-segment" });
    expect(rpc).toHaveBeenCalledWith("shift_room", expect.objectContaining({
      _booking_room_id: "old-segment", _to_room_id: "103", _new_rate: 3200,
      _tariff_choice: "keep", _reason: "Requested shift", _shifted_by: "actor",
    }));
  });
  it("does not report success or perform follow-up writes when a real conflict rejects the shift", async () => {
    rpc.mockResolvedValue({ data: null, error: new Error("Target room 103 is already assigned for part of this stay") });
    await expect(shiftRoomOp(params)).rejects.toThrow("already assigned");
    expect(from).not.toHaveBeenCalled();
    expect(rpc).toHaveBeenCalledTimes(1);
  });
  it("does not report success when more than one live target assignment is returned", async () => {
    rows.value.push({ id: "duplicate", booking_id: "booking", room_id: "103", status: "active" });
    await expect(shiftRoomOp(params)).rejects.toThrow("could not be verified");
    expect(rpc).toHaveBeenCalledTimes(1);
  });
});