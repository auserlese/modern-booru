import { useState } from "react";

import {
  type Because,
  type Decision,
  type EffectivePermission,
  EffectTag,
  PermissionKey,
} from "~/entities/admin";
import { m } from "~/shared/i18n";
import { cn } from "~/shared/lib/cn";
import { formatAgo } from "~/shared/lib/format";
import { Tip } from "~/shared/ui/components/Tip";
import { Button } from "~/shared/ui/primitives/button";

import { Block } from "./Block";

const DECISION: Record<Decision, { label: () => string; className: string }> = {
  allow: { label: m.admin_decision_allow, className: "text-success" },
  deny: { label: m.admin_decision_deny, className: "text-destructive" },
  conditional: { label: m.admin_decision_conditional, className: "text-warning" },
  none: { label: m.admin_decision_none, className: "text-subtle" },
};

function Reason({ because, overridden }: { because: Because; overridden: boolean }) {
  const source =
    because.via === "role" ? m.admin_because_role({ role: because.roleName }) : m.admin_because_direct();
  const notes = [
    because.via === "role" && because.conditional ? m.admin_because_conditional() : null,
    because.expiresAt ? m.admin_expires({ when: formatAgo(because.expiresAt) }) : null,
  ].filter((note) => note !== null);

  return (
    <li className={cn("flex flex-wrap items-center gap-x-2 gap-y-1 text-xs", overridden && "text-subtle")}>
      <EffectTag
        effect={because.effect}
        struck={overridden}
      />
      <span className={cn(overridden && "line-through")}>{source}</span>
      {notes.length > 0 ? <span className="text-subtle">{notes.join(" · ")}</span> : null}
    </li>
  );
}

function Row({ item }: { item: EffectivePermission }) {
  const decision = DECISION[item.decision];

  return (
    <li className="grid gap-x-4 gap-y-1.5 py-2.5 sm:grid-cols-[minmax(0,13rem)_6.5rem_minmax(0,1fr)] sm:items-start">
      <Tip label={item.entry.description}>
        <span
          tabIndex={0}
          className="w-fit rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <PermissionKey
            resource={item.entry.resource}
            action={item.entry.action}
          />
        </span>
      </Tip>
      <span className={cn("text-xs font-medium", decision.className)}>{decision.label()}</span>
      {item.because.length > 0 ? (
        <ul className="flex flex-col gap-1">
          {item.because.map((because) => (
            <Reason
              key={because.via === "role" ? because.role : "direct"}
              because={because}
              overridden={item.decision === "deny" && because.effect === "allow"}
            />
          ))}
        </ul>
      ) : (
        <span className="text-xs text-subtle">{m.admin_because_nothing()}</span>
      )}
    </li>
  );
}

/**
 * What the Account may do right now, entry by entry, and every role or grant behind each answer. A deny that wins is
 * shown beside the allows it overrides, struck through, so "why can't they" has its answer on one line.
 */
export function EffectiveBlock({ effective }: { effective: EffectivePermission[] }) {
  const [all, setAll] = useState(false);
  const relevant = effective.filter((item) => item.because.length > 0);
  const shown = all ? effective : relevant;

  return (
    <Block
      title={m.admin_user_effective()}
      aside={
        relevant.length < effective.length ? (
          <Button
            variant="ghost"
            size="xs"
            onClick={() => setAll((value) => !value)}
            aria-pressed={all}
            className="pointer-coarse:h-9"
          >
            {all ? m.admin_effective_relevant() : m.admin_effective_all({ count: effective.length })}
          </Button>
        ) : null
      }
    >
      <p className="pt-2 text-xs text-pretty text-muted-foreground">{m.admin_effective_intro()}</p>
      <ul className="divide-y">
        {shown.map((item) => (
          <Row
            key={item.entry.key}
            item={item}
          />
        ))}
      </ul>
    </Block>
  );
}
