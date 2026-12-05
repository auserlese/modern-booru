import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { LuX } from "react-icons/lu";

import { m } from "~/shared/i18n";
import { Button } from "~/shared/ui/primitives/button";

/**
 * A panel that slides over the right edge for one record, over the list it came from. Full width on a phone, where
 * it clears the notch and the home indicator. Escape, the backdrop and the close button all close it.
 */
export function AdminSheet({
  open,
  onClose,
  title,
  description,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <DialogPrimitive.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          onClose();
        }
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop className="fixed inset-0 z-50 bg-black/50 overlay-motion" />
        <DialogPrimitive.Popup className="fixed inset-y-0 right-0 z-50 flex w-full max-w-[min(44rem,100vw)] flex-col border-l bg-background pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] shadow-[-24px_0_60px_-20px_rgba(0,0,0,0.5)] outline-none transition-transform duration-260 ease-out-expo data-[ending-style]:translate-x-full data-[ending-style]:duration-160 data-[starting-style]:translate-x-full motion-reduce:transition-none">
          <header className="flex items-start gap-3 border-b px-5 py-4 max-sm:px-4">
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <DialogPrimitive.Title className="min-w-0 text-base font-semibold">{title}</DialogPrimitive.Title>
              {description ? (
                <DialogPrimitive.Description className="min-w-0 text-xs text-muted-foreground">
                  {description}
                </DialogPrimitive.Description>
              ) : null}
            </div>
            <DialogPrimitive.Close
              render={
                <Button
                  variant="ghost"
                  size="icon"
                  className="-mr-1.5 pointer-coarse:size-11"
                  aria-label={m.admin_close()}
                />
              }
            >
              <LuX />
            </DialogPrimitive.Close>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-5 pb-[calc(2rem+env(safe-area-inset-bottom))] max-sm:px-4">
            {children}
          </div>
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
