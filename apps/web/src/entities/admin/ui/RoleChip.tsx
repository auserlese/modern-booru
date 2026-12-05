import { LuClock } from "react-icons/lu";

import { m } from "~/shared/i18n";
import { cn } from "~/shared/lib/cn";
import { formatAgo } from "~/shared/lib/format";
import { Tip } from "~/shared/ui/components/Tip";

/** One role an Account holds. A time-boxed one carries a clock and says when it lapses. */
export function RoleChip({
  name,
  expiresAt,
  tone = "default",
}: {
  name: string;
  expiresAt: string | null;
  tone?: "default" | "strong";
}) {
  const chip = (
    <span
      tabIndex={expiresAt ? 0 : undefined}
      className={cn(
        "inline-flex h-6 shrink-0 items-center gap-1 rounded-md border px-1.5 text-xs whitespace-nowrap outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
        tone === "strong" ? "border-primary/40 bg-primary/10 text-foreground" : "text-muted-foreground"
      )}
    >
      {name}
      {expiresAt ? (
        <>
          <LuClock
            aria-hidden
            size={11}
            className="text-warning"
          />
          <span className="sr-only">{m.admin_expires({ when: formatAgo(expiresAt) })}</span>
        </>
      ) : null}
    </span>
  );

  return expiresAt ? <Tip label={m.admin_expires({ when: formatAgo(expiresAt) })}>{chip}</Tip> : chip;
}
