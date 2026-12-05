import { m } from "~/shared/i18n";
import { cn } from "~/shared/lib/cn";
import { Button } from "~/shared/ui/primitives/button";

/**
 * The bar that rises from the bottom while a form has unsaved edits: how many, a way back, and Save. `blocked` names
 * what must happen before Save works (a conflict to resolve). On a phone it sits above the tab bar and the home
 * indicator.
 */
export function SaveBar({
  count,
  saving,
  blocked,
  formId,
  onDiscard,
}: {
  count: number;
  saving: boolean;
  blocked?: string | undefined;
  formId: string;
  onDiscard: () => void;
}) {
  const visible = count > 0;

  return (
    <div
      aria-hidden={!visible}
      inert={!visible}
      className={cn(
        "pointer-events-none fixed inset-x-0 z-40 flex justify-center px-4 transition-[translate,opacity] duration-200 ease-out-expo motion-reduce:transition-none",
        "bottom-[calc(1rem+env(safe-area-inset-bottom))] max-[720px]:bottom-[calc(4rem+env(safe-area-inset-bottom))]",
        visible ? "translate-y-0 opacity-100" : "translate-y-3 opacity-0"
      )}
    >
      <div
        role="region"
        aria-label={m.admin_save_bar_label()}
        className="pointer-events-auto flex w-full max-w-xl items-center gap-3 rounded-lg border border-border-strong bg-card py-2 pr-2 pl-4 shadow-[0_12px_32px_-8px_rgba(0,0,0,0.45)]"
      >
        <p
          aria-live="polite"
          className="min-w-0 flex-1 truncate text-[13px]"
        >
          {blocked ? (
            <span className="text-warning">{blocked}</span>
          ) : (
            <span>{m.admin_save_bar_count({ count })}</span>
          )}
        </p>
        <Button
          type="button"
          variant="ghost"
          onClick={onDiscard}
          disabled={saving}
          className="pointer-coarse:h-11"
        >
          {m.admin_discard()}
        </Button>
        <Button
          type="submit"
          form={formId}
          disabled={saving || blocked !== undefined}
          className="pointer-coarse:h-11"
        >
          {saving ? m.admin_saving() : m.admin_save()}
        </Button>
      </div>
    </div>
  );
}
