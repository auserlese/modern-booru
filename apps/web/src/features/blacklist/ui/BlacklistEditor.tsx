import { useId } from "react";

import type { SourceId } from "@/shared/api";
import { m } from "@/shared/i18n";
import { cn } from "@/shared/lib/cn";
import { sectionTitle } from "@/shared/ui/components/section-title";

import { useBlacklist } from "../model/use-blacklist";

/** What is blacklisted for this Source, with a way to take an entry off. Entries are added elsewhere. */
export function BlacklistEditor({ source }: { source: SourceId }) {
  const blacklist = useBlacklist();
  const titleId = useId();
  const visibleRows = blacklist.rows.filter((row) => row.source === null || row.source === source);

  return (
    <section
      aria-labelledby={titleId}
      className="flex flex-col gap-3"
    >
      <h2
        id={titleId}
        className={cn(sectionTitle, "border-b pb-1.5")}
      >
        {m.blacklist_title()}
      </h2>

      {visibleRows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{m.blacklist_empty()}</p>
      ) : (
        <ul
          className="flex flex-wrap gap-1.5"
          data-testid="blacklist-chips"
        >
          {visibleRows.map((row) => (
            <li
              key={row.key}
              className="flex items-center gap-1 rounded-md border bg-card py-0.5 pr-0.5 pl-2 font-mono text-xs"
            >
              <span>{row.term}</span>
              {row.source === null ? (
                <span className="text-muted-foreground">{m.blacklist_all_badge()}</span>
              ) : null}
              <button
                type="button"
                aria-label={m.blacklist_remove({ term: row.term })}
                onClick={() => void blacklist.remove(row)}
                className="inline-flex size-5 items-center justify-center rounded-sm text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span aria-hidden>×</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
