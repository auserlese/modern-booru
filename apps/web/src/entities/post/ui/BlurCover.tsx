import { useState } from "react";

import { m } from "@/shared/i18n";
import { cn } from "@/shared/lib/cn";
import { BanIcon } from "@/shared/ui/components/icons";

/**
 * Hides a Post the Blacklist matched (blur mode) behind a blur and a cover that names the entry. Pressing the
 * cover reveals it; the Blacklist itself is not changed. The reveal is kept here unless the caller owns it
 * (a tile needs to know, to hide its hover overlay while the cover shows).
 */
export function BlurCover({
  term,
  compact = false,
  revealed: controlled,
  onReveal,
  children,
}: {
  /** The Blacklist entry that matched, or null for a Post that is shown as is. */
  term: string | null;
  compact?: boolean;
  revealed?: boolean;
  onReveal?: () => void;
  children: React.ReactNode;
}) {
  const [own, setOwn] = useState(false);
  const revealed = controlled ?? own;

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
        className={cn(
          "pointer-events-none size-full scale-110",
          compact ? "blur-[18px]" : "blur-2xl"
        )}
      >
        {children}
      </div>
      <button
        type="button"
        aria-label={`${m.post_blacklisted({ term })}. ${m.post_blacklisted_reveal()}`}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          setOwn(true);
          onReveal?.();
        }}
        className={cn(
          "absolute inset-0 z-10 flex flex-col items-center justify-center bg-background/40 p-2 text-center outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
          compact ? "gap-1" : "gap-2 text-sm"
        )}
      >
        <span
          aria-hidden
          className="flex size-[26px] items-center justify-center rounded-full border border-destructive text-destructive"
        >
          <BanIcon />
        </span>
        <span className="text-[11px] tracking-[0.1em] text-destructive uppercase">
          {m.post_blacklisted_label()}
        </span>
        <span className="max-w-full truncate font-mono text-[11px] text-foreground">{term}</span>
        <span className="text-[10px] text-muted-foreground">{m.post_cover_hint()}</span>
      </button>
    </div>
  );
}
