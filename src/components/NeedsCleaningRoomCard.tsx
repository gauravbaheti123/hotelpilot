import { useEffect, useRef, useState } from "react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

/** Only the dashboard's unoccupied needs-cleaning state uses this card. */
export function NeedsCleaningRoomCard({ roomNumber, onPick }: {
  roomNumber: string; onPick: () => void;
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
            role="button" tabIndex={0} aria-label={`Room ${roomNumber} — Needs cleaning`}
            className="relative flex min-h-[168px] cursor-pointer flex-col overflow-hidden rounded-xl border border-room-cleaning-border bg-room-cleaning transition focus-visible:outline-2 focus-visible:outline-ring"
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
                <span className="truncate text-room-cleaning-foreground" style={{ fontSize: 20, fontWeight: 700, lineHeight: 1 }}>{roomNumber}</span>
              </div>
              <svg aria-hidden="true" viewBox="0 0 88 80" className="mx-auto my-auto h-14 w-[63px] opacity-70" fill="none">
                <ellipse cx="47" cy="72" rx="24" ry="4" fill="#DACDB0" opacity=".35" />
                <path d="M59 9 40 47" stroke="#795640" strokeWidth="8" strokeLinecap="round" />
                <path d="M59 9 40 47" stroke="#BA8962" strokeWidth="4" strokeLinecap="round" />
                <path d="m34 39 17 8-1 8-21-10z" fill="#739D87" stroke="#466D5A" strokeWidth="2" strokeLinejoin="round" />
                <path d="m29 45 21 10 9 15c-13 6-29 0-39-11z" fill="#EAC17E" stroke="#AA7B3C" strokeWidth="2" strokeLinejoin="round" />
                <path d="m33 50-6 12m13-8-6 13m13-10-5 13m11-8-3 10" stroke="#BE8C47" strokeWidth="2" strokeLinecap="round" />
                <path d="m19 29 2-5 2 5 5 2-5 2-2 5-2-5-5-2zM68 40l1-3 1 3 3 1-3 1-1 3-1-3-3-1z" fill="#CDA567" />
              </svg>
            </div>
          </div>
        </TooltipTrigger>
        <TooltipContent>Needs cleaning</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}