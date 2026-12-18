import { beforeEach, describe, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({
  active: false,
  connect: vi.fn(), disconnect: vi.fn(), find: vi.fn(), print: vi.fn(),
}));
vi.mock("qz-tray", () => ({ default: {
  websocket: { isActive: () => mock.active, connect: mock.connect, disconnect: mock.disconnect },
  security: { setCertificatePromise: vi.fn(), setSignatureAlgorithm: vi.fn(), setSignaturePromise: vi.fn() },
  printers: { find: mock.find }, configs: { create: vi.fn(() => ({})) }, print: mock.print,
} }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/lib/htmlRaster", () => ({ rasterizeHtmlToPng: vi.fn() }));

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  mock.active = false;
  mock.connect.mockImplementation(async () => { mock.active = true; });
  mock.disconnect.mockImplementation(async () => { mock.active = false; });
  mock.find.mockResolvedValue("MOTELPOS");
  mock.print.mockResolvedValue(undefined);
});

describe("QZ readiness", () => {
  it("waits for a shared CONNECTING handshake before concurrent lookups and print jobs", async () => {
    let finish!: () => void;
    mock.connect.mockImplementation(() => {
      mock.active = true; // QZ isActive() becomes true before sendData exists.
      return new Promise<void>((resolve) => { finish = resolve; });
    });
    const qz = await import("../lib/qzPrint");
    const connection = qz.connectQZ();
    const first = qz.printToPrinter("MOTELPOS", "<html><body>Bill</body></html>", "A4");
    const second = qz.printToPrinter("MOTELPOS", "<html><body>Bill</body></html>", "A4");
    expect(qz.isQZConnected()).toBe(false);
    expect(mock.find).not.toHaveBeenCalled();
    expect(mock.print).not.toHaveBeenCalled();
    finish();
    await Promise.all([connection, first, second]);
    expect(mock.connect).toHaveBeenCalledTimes(1);
    expect(mock.disconnect).not.toHaveBeenCalled();
    expect(mock.find).toHaveBeenCalledTimes(2);
    expect(mock.find).toHaveBeenCalledWith("MOTELPOS");
    expect(mock.print).toHaveBeenCalledTimes(2);
  });

  it("reports a failed handshake without looking up or blaming the printer", async () => {
    mock.connect.mockRejectedValue(new Error("Connection refused"));
    const qz = await import("../lib/qzPrint");
    await expect(qz.printToPrinter("MOTELPOS", "Bill", "A4")).rejects.toThrow("QZ Tray not connected");
    expect(mock.find).not.toHaveBeenCalled();
    expect(mock.print).not.toHaveBeenCalled();
  });

  it("does not mislabel sendData errors as a missing printer", async () => {
    mock.find.mockRejectedValue(new Error("connection.sendData is not a function"));
    const qz = await import("../lib/qzPrint");
    await expect(qz.printToPrinter("MOTELPOS", "Bill", "A4")).rejects.toThrow("QZ Tray connection failed");
  });

  it("retains the missing-printer message when the requested printer is genuinely missing", async () => {
    mock.find.mockRejectedValue(new Error("Cannot find printer MOTELPOS"));
    const qz = await import("../lib/qzPrint");
    await expect(qz.printToPrinter("MOTELPOS", "Bill", "A4")).rejects.toThrow('Printer "MOTELPOS" not found');
  });

  it("distinguishes signing/lookup failures from a missing printer", async () => {
    mock.find.mockRejectedValue(new Error("Signing failed"));
    const qz = await import("../lib/qzPrint");
    await expect(qz.printToPrinter("MOTELPOS", "Bill", "A4")).rejects.toThrow("QZ Tray printer lookup failed");
  });
});
