import { LuCornerDownLeft } from "react-icons/lu";

import { m } from "~/shared/i18n";

import type { JoinWindow } from "../model/space-hint";

/**
 * Tags are separated by spaces, so a name typed with spaces became several tags. When the words joined with
 * underscores are a tag, say so and offer the one tap that swaps them.
 */
export function SpaceHint({ window, onApply }: { window: JoinWindow; onApply: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <p className="min-w-0 flex-1 text-muted-foreground">
        {m.search_space_hint({ count: window.length, tag: window.name })}
      </p>
      <button
        type="button"
        onClick={onApply}
        className="inline-flex min-h-8 items-center gap-1.5 rounded-full bg-primary px-3 text-xs font-medium text-primary-foreground outline-none hover:bg-primary/80 focus-visible:ring-2 focus-visible:ring-ring/60"
      >
        <LuCornerDownLeft aria-hidden />
        {m.search_space_hint_apply()}
      </button>
    </div>
  );
}
