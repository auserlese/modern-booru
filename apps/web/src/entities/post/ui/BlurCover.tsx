import { useState } from "react";

import { m } from "@/shared/i18n";
import { cn } from "@/shared/lib/cn";

/**
 * Hides a Post the Blacklist matched (blur mode) behind a blur and a cover that names the entry. Pressing the
 * cover reveals it for as long as this component stays mounted; the Blacklist itself is not changed.
 */
export function BlurCover({
  term,
  compact = false,
  children,
}: {
  /** The Blacklist entry that matched, or null for a Post that is shown as is. */
  term: string | null;
  compact?: boolean;
  children: React.ReactNode;
}) {
  const [revealed, setRevealed] = useState(false);

  if (term === null || revealed) {
    return <>{children}</>;
  }

  return (
    <div
      data-testid="blur-cover"
      className="relative size-full overflow-hidden"
    >
      <div
        aria-hidden
        className="pointer-events-none size-full scale-110 blur-2xl"
      >
        {children}
      </div>
      <div
        className={cn(
          "absolute inset-0 flex flex-col items-center justify-center gap-2 bg-background/40 p-2 text-center",
          compact ? "text-[11px]" : "text-sm"
        )}
      >
        <span className="font-mono">{m.post_blacklisted({ term })}</span>
        <button
          type="button"
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            setRevealed(true);
          }}
          className="relative z-10 rounded-md border bg-background/90 px-2 py-1 font-mono outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
        >
          {m.post_blacklisted_reveal()}
        </button>
      </div>
    </div>
  );
}
