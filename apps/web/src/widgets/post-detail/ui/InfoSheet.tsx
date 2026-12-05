import { type CSSProperties, useRef, useState } from "react";

import { m } from "~/shared/i18n";
import { cn } from "~/shared/lib/cn";

/** The part of the sheet that stays on screen when it is closed: the grab handle and the bottom safe area. */
const PEEK = "calc(28px + env(safe-area-inset-bottom))";
/** Past this share of the sheet's travel, or this speed in px/ms, a release finishes the move in its direction. */
const COMMIT_SHARE = 0.25;
const COMMIT_SPEED = 0.5;

/**
 * Below the sidebar breakpoint the details sit in a sheet over the full-screen image. Closed, only the handle shows.
 * Dragging the handle moves the sheet with the finger and a release settles it open or closed; the handle is also a
 * button, so a tap or Enter toggles it. From `lg` up it is a plain aside, the sidebar.
 */
export function InfoSheet({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [drag, setDrag] = useState<number | null>(null);
  const sheet = useRef<HTMLElement>(null);
  const start = useRef({ y: 0, at: 0, moved: false, origin: 0 });

  const travel = () => Math.max(1, (sheet.current?.offsetHeight ?? 1) - 28);
  const y = drag !== null ? `${drag}px` : open ? "0px" : `calc(100% - ${PEEK})`;
  const sheetStyle: CSSProperties & { "--sheet-y": string } = { "--sheet-y": y };

  return (
    <aside
      ref={sheet}
      data-open={open || drag !== null}
      style={sheetStyle}
      className={cn(
        "group/sheet absolute inset-x-0 bottom-0 z-20 flex h-[88dvh] translate-y-(--sheet-y) flex-col rounded-t-2xl border-t bg-background shadow-[0_-12px_40px_rgba(0,0,0,0.45)]",
        drag === null &&
          "motion-safe:transition-transform motion-safe:duration-300 motion-safe:ease-out-expo",
        "lg:static lg:h-auto lg:w-[340px] lg:translate-y-0 lg:rounded-none lg:border-t-0 lg:border-l lg:shadow-none lg:col-start-2 lg:row-start-1 lg:overflow-y-auto"
      )}
    >
      <button
        type="button"
        aria-expanded={open}
        aria-label={open ? m.detail_sheet_close() : m.detail_sheet_open()}
        onClick={() => {
          if (!start.current.moved) {
            setOpen(!open);
          }
        }}
        onPointerDown={(event) => {
          const origin = drag ?? (open ? 0 : travel());

          event.currentTarget.setPointerCapture(event.pointerId);
          start.current = { y: event.clientY - origin, at: event.timeStamp, moved: false, origin };
          setDrag(origin);
        }}
        onPointerMove={(event) => {
          if (drag === null) {
            return;
          }

          const next = Math.min(travel(), Math.max(0, event.clientY - start.current.y));

          if (Math.abs(next - start.current.origin) > 4) {
            start.current.moved = true;
          }

          setDrag(next);
        }}
        onPointerUp={(event) => {
          if (drag === null) {
            return;
          }

          const delta = drag - (open ? 0 : travel());
          const speed = delta / Math.max(1, event.timeStamp - start.current.at);

          if (start.current.moved) {
            const flip = open
              ? delta > travel() * COMMIT_SHARE || speed > COMMIT_SPEED
              : -delta > travel() * COMMIT_SHARE || -speed > COMMIT_SPEED;

            setOpen(flip ? !open : open);
          }

          setDrag(null);
          window.setTimeout(() => {
            start.current.moved = false;
          }, 0);
        }}
        onPointerCancel={() => setDrag(null)}
        className="flex h-7 w-full flex-none touch-none items-center justify-center outline-none focus-visible:ring-3 focus-visible:ring-ring/50 lg:hidden"
      >
        <span
          aria-hidden
          className="h-1 w-10 rounded-full bg-border-strong"
        />
      </button>
      <div className="max-lg:group-data-[open=false]/sheet:invisible motion-safe:transition-[visibility] motion-safe:duration-300 flex min-h-0 flex-1 flex-col gap-[22px] overflow-y-auto overscroll-contain px-[18px] pt-2 pb-[calc(60px+env(safe-area-inset-bottom))] lg:px-[18px] lg:pt-5 lg:pb-[60px]">
        {children}
      </div>
    </aside>
  );
}
