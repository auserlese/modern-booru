import { useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";

import { autocompleteQuery } from "@/entities/tag";
import type { SourceId } from "@/shared/api";
import { m } from "@/shared/i18n";
import { useDebounced } from "@/shared/lib/use-debounced";
import { describeError } from "@/shared/ui/components/describe-error";
import { Button } from "@/shared/ui/primitives/button";
import { Checkbox } from "@/shared/ui/primitives/checkbox";
import { Input } from "@/shared/ui/primitives/input";

import { useBlacklist } from "../model/use-blacklist";

/** Tags and Queries to blur or hide, per Source or for all of them, with suggestions from the Source's tag search. */
export function BlacklistEditor({ source, hidden }: { source: SourceId; hidden: number }) {
  const blacklist = useBlacklist();
  const [draft, setDraft] = useState("");
  const [allSources, setAllSources] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputId = useId();
  const text = draft.trim().replaceAll(/\s+/g, "_").toLowerCase();
  const debounced = useDebounced(text, 200);
  const suggestable = debounced.length >= 2 && !/["*:<>=.-]/.test(debounced) && debounced === text;
  const suggestions = useQuery({
    ...autocompleteQuery(source, debounced),
    enabled: suggestable,
  });
  const options = suggestable ? (suggestions.data ?? []) : [];
  const visibleRows = blacklist.rows.filter((row) => row.source === null || row.source === source);

  const add = async (term: string) => {
    const trimmed = term.trim();

    if (trimmed === "") {
      return;
    }

    setError(null);

    try {
      await blacklist.add(trimmed, allSources ? null : source);
      setDraft("");
    } catch (failure) {
      setError(
        describeError(failure, "") === m.error_generic()
          ? m.blacklist_invalid()
          : describeError(failure, "")
      );
    }
  };

  return (
    <section
      aria-labelledby={`${inputId}-title`}
      className="flex flex-col gap-3"
    >
      <div className="flex items-baseline justify-between gap-2">
        <h2
          id={`${inputId}-title`}
          className="font-mono text-xs tracking-widest text-muted-foreground uppercase"
        >
          {m.blacklist_title()}
        </h2>
        {hidden > 0 ? (
          <span
            data-testid="rail-hidden"
            className="font-mono text-xs text-muted-foreground"
          >
            {m.blacklist_hidden({ count: hidden })}
          </span>
        ) : null}
      </div>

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

      <form
        className="flex items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void add(draft);
        }}
      >
        <label
          htmlFor={inputId}
          className="sr-only"
        >
          {m.blacklist_add_label()}
        </label>
        <Input
          id={inputId}
          value={draft}
          maxLength={100}
          placeholder={m.blacklist_add_placeholder()}
          aria-invalid={error !== null}
          className="h-8"
          onChange={(event) => {
            setDraft(event.target.value);
          }}
        />
        <Button
          type="submit"
          size="sm"
          disabled={draft.trim() === ""}
        >
          {m.blacklist_add()}
        </Button>
      </form>

      {options.length > 0 ? (
        <ul
          aria-label={m.blacklist_suggestions()}
          className="flex flex-col rounded-lg border bg-card p-1"
        >
          {options.map((tag) => (
            <li key={tag.name}>
              <button
                type="button"
                onClick={() => void add(tag.name)}
                className="w-full truncate rounded-md px-2 py-1 text-left font-mono text-xs outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
              >
                {tag.name}
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      <label className="flex cursor-pointer items-center gap-2 text-sm">
        <Checkbox
          checked={allSources}
          onCheckedChange={setAllSources}
        />
        {m.blacklist_all_sources()}
      </label>

      {error ? (
        <p
          role="alert"
          className="text-sm text-destructive"
        >
          {error}
        </p>
      ) : null}
      {blacklist.isAccount ? null : (
        <p className="text-xs text-muted-foreground">{m.blacklist_local_hint()}</p>
      )}
    </section>
  );
}
