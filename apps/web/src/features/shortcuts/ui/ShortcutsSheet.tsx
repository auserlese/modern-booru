import { m } from "@/shared/i18n";
import { shortcuts, type ShortcutScope } from "@/shared/lib/shortcuts/registry";
import { useShortcuts } from "@/shared/lib/shortcuts/use-shortcuts";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@/shared/ui/primitives/dialog";
import { Button } from "@/shared/ui/primitives/button";

import { shortcutsSheet, useShortcutsSheetOpen } from "../model/sheet";
import { cn } from "@/shared/lib/cn";
import { sectionTitle } from "@/shared/ui/components/section-title";

const scopes: readonly [ShortcutScope, () => string][] = [
  ["global", m.shortcuts_scope_global],
  ["grid", m.shortcuts_scope_grid],
  ["detail", m.shortcuts_scope_detail],
];

/** Mounted once at the root: owns the `?` key and renders the sheet listing every shortcut. */
export function ShortcutsHost() {
  const open = useShortcutsSheetOpen();

  useShortcuts({
    help: (event) => {
      event.preventDefault();
      shortcutsSheet.toggle();
    },
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          shortcutsSheet.close();
        }
      }}
    >
      <DialogContent
        data-testid="shortcuts-sheet"
        className="z-[60] max-w-md p-5"
      >
        <DialogTitle className="mb-3 text-base font-medium">{m.shortcuts_title()}</DialogTitle>
        {scopes.map(([scope, title]) => (
          <section
            key={scope}
            className="mb-4"
          >
            <h3 className={cn(sectionTitle, "mb-1.5")}>{title()}</h3>
            <dl className="space-y-1.5 text-sm">
              {shortcuts
                .filter((shortcut) => shortcut.scope === scope)
                .map((shortcut) => (
                  <div
                    key={shortcut.id}
                    className="flex items-center justify-between gap-3"
                  >
                    <dt>{shortcut.description()}</dt>
                    <dd className="flex gap-1">
                      {shortcut.display.map((keys) => (
                        <kbd
                          key={keys}
                          className="rounded-md border bg-muted px-1.5 py-0.5 font-mono text-xs"
                        >
                          {keys}
                        </kbd>
                      ))}
                    </dd>
                  </div>
                ))}
            </dl>
          </section>
        ))}
        <DialogClose
          render={
            <Button
              variant="outline"
              size="sm"
            />
          }
        >
          {m.shortcuts_close()}
        </DialogClose>
      </DialogContent>
    </Dialog>
  );
}

/** A small button that opens the sheet, for places where the key is not obvious. */
export function ShortcutsButton({ className }: { className?: string }) {
  return (
    <button
      type="button"
      aria-label={m.shortcuts_open()}
      title={m.shortcuts_open()}
      onClick={shortcutsSheet.open}
      className={className}
    >
      <span aria-hidden>?</span>
    </button>
  );
}
