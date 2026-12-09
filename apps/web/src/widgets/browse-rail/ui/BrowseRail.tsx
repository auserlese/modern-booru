import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { lazy, Suspense } from "react";
import { LuX } from "react-icons/lu";

import { m } from "~/shared/i18n";
import { cn } from "~/shared/lib/cn";
import type { BrowseParams } from "~/shared/lib/routes";
import { Button } from "~/shared/ui/primitives/button";

// The rail is secondary to the grid and, on a phone, not even shown: its own chunk, hydrated once the grid's is done.
const RailBody = lazy(() => import("./RailBody"));

/**
 * The sidebar of the browse page: the Account's saved searches and Blacklist, then the tags on screen.
 * It stays mounted when closed so it can slide and fade (the wrapper animates its width, because a grid column list with `minmax()` cannot be animated); closed, it is inert and hidden from assistive technology.
 * `overflow-x-clip` hides the width it is squeezed out of without making a scroll container, which would end its stickiness.
 */
export function BrowseRail({
  search,
  open,
  followsScreen = false,
  drawer = false,
  onClose,
}: {
  search: BrowseParams;
  open: boolean;
  /** Nobody chose open or closed, so the screen does: the server cannot tell a phone, so CSS keeps it off a narrow one. */
  followsScreen?: boolean;
  /** A narrow screen: the rail is a drawer over the grid instead of a column beside it. */
  drawer?: boolean;
  onClose?: () => void;
}) {
  if (drawer) {
    return (
      <DialogPrimitive.Root
        open={open}
        onOpenChange={(next) => {
          if (!next) {
            onClose?.();
          }
        }}
      >
        <DialogPrimitive.Portal>
          <DialogPrimitive.Backdrop className="fixed inset-0 z-50 bg-black/50 overlay-motion" />
          <DialogPrimitive.Popup className="fixed inset-y-0 left-0 z-50 flex w-[min(20rem,calc(100vw-3rem))] flex-col border-r bg-background pt-[env(safe-area-inset-top)] pl-[env(safe-area-inset-left)] shadow-[24px_0_60px_-20px_rgba(0,0,0,0.5)] outline-none transition-transform duration-260 ease-out-expo data-[ending-style]:-translate-x-full data-[ending-style]:duration-160 data-[starting-style]:-translate-x-full motion-reduce:transition-none">
            <header className="flex items-center gap-3 border-b px-4 py-2.5">
              <DialogPrimitive.Title className="min-w-0 flex-1 text-sm font-semibold">
                {m.rail_label()}
              </DialogPrimitive.Title>
              <DialogPrimitive.Close
                render={
                  <Button
                    variant="ghost"
                    size="icon"
                    className="-mr-1.5 pointer-coarse:size-11"
                    aria-label={m.head_toggle_hide()}
                  />
                }
              >
                <LuX />
              </DialogPrimitive.Close>
            </header>
            <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain px-4 pt-4 pb-[calc(2rem+env(safe-area-inset-bottom))] text-[13px]">
              <Suspense fallback={null}>
                <RailBody search={search} />
              </Suspense>
            </div>
          </DialogPrimitive.Popup>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    );
  }

  return (
    <div
      inert={!open}
      aria-hidden={!open}
      className={cn(
        "min-w-0 lg:overflow-x-clip lg:transition-[width] lg:duration-300 lg:ease-out-expo motion-reduce:transition-none",
        open ? cn("lg:w-[260px]", followsScreen && "max-lg:hidden") : "lg:w-0 max-lg:hidden"
      )}
    >
      <aside
        aria-label={m.rail_label()}
        className={cn(
          "flex flex-col gap-5 border-b bg-background px-4 pt-4 pb-6 text-[13px] transition-opacity duration-200 motion-reduce:transition-none lg:sticky lg:top-14 lg:h-[calc(100vh-3.5rem)] lg:w-[260px] lg:overflow-y-auto lg:overscroll-contain lg:[scrollbar-width:thin] lg:[scrollbar-color:var(--border-strong)_transparent] lg:border-r lg:border-b-0 lg:pr-3.5 lg:pb-10 lg:pl-4",
          !open && "opacity-0"
        )}
      >
        <Suspense fallback={null}>
          <RailBody search={search} />
        </Suspense>
      </aside>
    </div>
  );
}
