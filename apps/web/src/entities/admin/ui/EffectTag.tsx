import { LuBan, LuCheck } from "react-icons/lu";

import { m } from "~/shared/i18n";
import { cn } from "~/shared/lib/cn";

import type { Effect } from "../api/contract";

const LOOK: Record<Effect, { className: string; icon: React.ReactNode; label: () => string }> = {
  allow: { className: "bg-success/12 text-success", icon: <LuCheck size={11} />, label: m.admin_effect_allow },
  deny: { className: "bg-destructive/12 text-destructive", icon: <LuBan size={11} />, label: m.admin_effect_deny },
};

/** Allow or deny, in the two colours the matrix and the grants share. */
export function EffectTag({ effect, struck = false }: { effect: Effect; struck?: boolean }) {
  const look = LOOK[effect];

  return (
    <span
      className={cn(
        "inline-flex h-5 shrink-0 items-center gap-1 rounded-md px-1.5 font-mono text-[10.5px] tracking-[0.04em] uppercase",
        look.className,
        struck && "line-through opacity-60"
      )}
    >
      <span aria-hidden>{look.icon}</span>
      {look.label()}
    </span>
  );
}
