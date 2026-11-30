import { LuThumbsUp } from "react-icons/lu";

import { m } from "~/shared/i18n";
import { cn } from "~/shared/lib/cn";
import { InputGroup, InputGroupAddon, InputGroupInput } from "~/shared/ui/primitives/input-group";

import type { ScoreBounds } from "../model/query-filters";

const PRESETS = [10, 35, 100, 250] as const;

const parse = (text: string): number | null => {
  const value = Number.parseInt(text, 10);

  return Number.isNaN(value) ? null : value;
};

/** A bound is committed when its field loses focus or Enter is pressed, so typing `35` does not search `3` first. */
function BoundField({
  label,
  placeholder,
  value,
  onCommit,
}: {
  label: string;
  placeholder: string;
  value: number | null;
  onCommit: (value: number | null) => void;
}) {
  return (
    <InputGroup className="h-9 min-w-0 flex-1">
      <InputGroupAddon>{label}</InputGroupAddon>
      <InputGroupInput
        key={value}
        type="text"
        inputMode="numeric"
        aria-label={label}
        placeholder={placeholder}
        defaultValue={value ?? ""}
        className="text-right font-mono tabular-nums"
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.currentTarget.blur();
          }
        }}
        onBlur={(event) => {
          const next = parse(event.currentTarget.value);

          if (next !== value) {
            onCommit(next);
          }
        }}
      />
    </InputGroup>
  );
}

/** The score filter: a Min and a Max field, and presets for the common minimums. */
export function ScoreFilter({
  bounds,
  onChange,
}: {
  bounds: ScoreBounds;
  onChange: (bounds: ScoreBounds) => void;
}) {
  const { min, max } = bounds;

  return (
    <section
      aria-labelledby="filters-score"
      className="flex flex-col gap-2.5 px-3 py-3"
    >
      <h3
        id="filters-score"
        className="flex items-center gap-2 text-sm"
      >
        <LuThumbsUp
          size={16}
          className="text-muted-foreground"
        />
        <span className="flex-1">{m.filters_score_title()}</span>
        {min !== null || max !== null ? (
          <span className="font-mono text-xs tabular-nums text-foreground">
            {min !== null && max !== null ? `${min} – ${max}` : min !== null ? `≥ ${min}` : `≤ ${max}`}
          </span>
        ) : null}
      </h3>
      <div className="flex items-center gap-2">
        <BoundField
          label={m.filters_score_min()}
          placeholder={m.filters_score_any()}
          value={min}
          onCommit={(next) => {
            onChange({ min: next, max });
          }}
        />
        <span
          aria-hidden
          className="text-muted-foreground"
        >
          –
        </span>
        <BoundField
          label={m.filters_score_max()}
          placeholder={m.filters_score_any()}
          value={max}
          onCommit={(next) => {
            onChange({ min, max: next });
          }}
        />
      </div>
      <div className="flex flex-wrap gap-1.5">
        {PRESETS.map((preset) => {
          const active = min === preset;

          return (
            <button
              key={preset}
              type="button"
              aria-pressed={active}
              onClick={() => {
                onChange({ min: active ? null : preset, max });
              }}
              className={cn(
                "h-7 rounded-full border px-3 font-mono text-xs tabular-nums text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60",
                active && "border-primary bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary"
              )}
            >
              {preset}+
            </button>
          );
        })}
      </div>
    </section>
  );
}
