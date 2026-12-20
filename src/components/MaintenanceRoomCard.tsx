import { Wrench } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

/** Visual-only maintenance tile for the dashboard Room tab. */
export function MaintenanceRoomCard({ roomNumber, note, onPick }: {
  roomNumber: string; note: string | null; onPick: () => void;
}) {
  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressed = useRef(false);
  const clearPress = () => { if (timer.current) clearTimeout(timer.current); timer.current = null; };
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const pick = () => {
    if (longPressed.current) { longPressed.current = false; return; }
    setOpen(false); onPick();
  };
  return (
    <TooltipProvider delayDuration={250}>
      <Tooltip open={open} onOpenChange={setOpen}>
        <TooltipTrigger asChild>
          <div
            role="button" tabIndex={0} aria-label={`Room ${roomNumber} — Maintenance${note ? ` — ${note}` : ""}`}
            className="relative flex min-h-[118px] cursor-pointer flex-col overflow-hidden rounded-xl border border-room-cleaning-border bg-[rgba(233,234,236,0.7)] transition focus-visible:outline-2 focus-visible:outline-ring"
            onClick={pick}
            onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); pick(); } }}
            onPointerDown={(event) => {
              if (event.pointerType === "touch") {
                longPressed.current = false;
                clearPress();
                timer.current = setTimeout(() => { longPressed.current = true; setOpen(true); }, 500);
              }
            }}
            onPointerUp={clearPress}
            onPointerCancel={() => { clearPress(); setOpen(false); }}
            onPointerLeave={() => { clearPress(); setOpen(false); }}
            onBlur={() => setOpen(false)}
          >
            <div className="flex min-h-0 min-w-0 flex-1 flex-col px-2 pt-1.5 pb-1">
              <div className="flex min-w-0 items-start justify-between gap-1.5">
                <span className="truncate text-[#374151]" style={{ fontSize: 20, fontWeight: 700, lineHeight: 1 }}>{roomNumber}</span>
              </div>
              <div className="my-auto flex min-w-0 flex-col items-center gap-1 text-[#4B5563]">
                <Wrench aria-hidden="true" className="h-7 w-7 text-[#6B7280]" />
                {note && <span className="block w-full truncate text-center text-[11px]">{note}</span>}
              </div>
            </div>
          </div>
        </TooltipTrigger>
        <TooltipContent className="max-w-xs break-words">{note || "Maintenance"}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}