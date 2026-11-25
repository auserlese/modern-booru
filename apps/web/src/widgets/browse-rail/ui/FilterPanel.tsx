import { useId, useState } from "react";
import { useNavigate } from "react-router";

import { m } from "@/shared/i18n";
import { cn } from "@/shared/lib/cn";
import type { BrowseParams } from "@/shared/lib/routes";
import { browseHref } from "@/shared/lib/routes";
import { sectionTitle } from "@/shared/ui/components/section-title";
import { Segmented } from "@/shared/ui/components/Segmented";
import { Slider } from "@/shared/ui/primitives/slider";

import {
  MAX_SCORE,
  type RatingLevel,
  minScore,
  ratingLevel,
  readQuery,
  withMinScore,
  withRating,
} from "../model/query-filters";

const first = (value: number | readonly number[]) =>
  typeof value === "number" ? value : (value[0] ?? 0);

/** Rating and a minimum score, each a section of its own. Each is a term of the search, so the URL stays the truth. */
export function FilterPanel({ search }: { search: BrowseParams }) {
  const navigate = useNavigate();
  const query = readQuery(search.q);
  const committed = minScore(query);
  const [dragging, setDragging] = useState<number | null>(null);
  const draft = dragging ?? committed;
  const scoreId = useId();
  const go = (q: string) => void navigate(browseHref({ source: search.source, q }));

  return (
    <>
      <section className="flex flex-col gap-3">
        <h2 className={cn(sectionTitle, "border-b pb-1.5")}>{m.filters_rating()}</h2>
        <Segmented<RatingLevel>
          label={m.filters_rating()}
          variant="bar"
          value={ratingLevel(query)}
          options={[
            { value: "all", label: m.filters_rating_all() },
            { value: "safe", label: m.filters_rating_safe() },
            { value: "sensitive", label: m.filters_rating_sensitive() },
          ]}
          onChange={(level) => {
            go(withRating(query, level));
          }}
        />
      </section>

      <section className="flex flex-col gap-3">
        <h2 className={cn(sectionTitle, "flex items-baseline justify-between border-b pb-1.5")}>
          <label htmlFor={scoreId}>{m.filters_score()}</label>
          <span className="tabular-nums text-foreground">{draft}</span>
        </h2>
        <Slider
          id={scoreId}
          min={0}
          max={MAX_SCORE}
          step={5}
          value={draft}
          onValueChange={(value: number | readonly number[]) => {
            setDragging(first(value));
          }}
          onValueCommitted={(value: number | readonly number[]) => {
            setDragging(null);
            go(withMinScore(query, first(value)));
          }}
        />
      </section>
    </>
  );
}
