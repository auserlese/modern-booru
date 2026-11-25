import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";

import { useAccount } from "@/entities/account";
import {
  createSavedSearch,
  deleteSavedSearch,
  savedSearchesKey,
  savedSearchesQuery,
} from "@/entities/saved-search";
import { m } from "@/shared/i18n";
import type { BrowseParams } from "@/shared/lib/routes";
import { browseHref } from "@/shared/lib/routes";
import { describeError } from "@/shared/ui/components/describe-error";
import { Button } from "@/shared/ui/primitives/button";
import { Input } from "@/shared/ui/primitives/input";
import { cn } from "@/shared/lib/cn";
import { sectionTitle } from "@/shared/ui/components/section-title";
import { AppLink } from "@/shared/ui/components/app-link";

/** The Account's saved searches for this Source, and a way to keep the search on screen. */
export function SavedSearches({ search }: { search: BrowseParams }) {
  const { account } = useAccount();
  const client = useQueryClient();
  const saved = useQuery({ ...savedSearchesQuery(search.source), enabled: account !== null });
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const nameId = useId();
  const refresh = () => client.invalidateQueries({ queryKey: savedSearchesKey });

  const save = async () => {
    const trimmed = name.trim();

    if (trimmed === "") {
      return;
    }

    setError(null);

    try {
      await createSavedSearch({
        source: search.source,
        name: trimmed,
        q: search.q,
        raw: search.raw,
      });
      setName("");
      setNaming(false);
      await refresh();
    } catch (failure) {
      setError(describeError(failure, ""));
    }
  };

  const remove = async (id: string) => {
    await deleteSavedSearch(id);
    await refresh();
  };

  return (
    <section
      aria-labelledby={`${nameId}-title`}
      className="flex flex-col gap-3"
    >
      <h2
        id={`${nameId}-title`}
        className={cn(sectionTitle, "border-b pb-1.5")}
      >
        {m.saved_title()}
      </h2>

      {!account ? (
        <p className="text-sm text-muted-foreground">
          <AppLink
            to="/login"
            className="text-primary hover:underline"
          >
            {m.saved_login()}
          </AppLink>
        </p>
      ) : (
        <>
          {saved.data?.items.length === 0 ? (
            <p className="text-sm text-muted-foreground">{m.saved_empty()}</p>
          ) : (
            <ul
              className="flex flex-col gap-0.5"
              data-testid="saved-searches"
            >
              {saved.data?.items.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center gap-1"
                >
                  <AppLink
                    to={browseHref({ source: item.source, q: item.q, raw: item.raw })}
                    title={item.q}
                    className="min-w-0 flex-1 truncate rounded-md px-2 py-1 text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {item.name}
                    {item.raw ? (
                      <span className="ml-1.5 font-mono text-[10px] text-muted-foreground uppercase">
                        {m.saved_raw_badge()}
                      </span>
                    ) : null}
                  </AppLink>
                  <button
                    type="button"
                    aria-label={m.saved_remove({ name: item.name })}
                    onClick={() => void remove(item.id)}
                    className="inline-flex size-6 shrink-0 items-center justify-center rounded-sm text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span aria-hidden>×</span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {naming ? (
            <form
              className="flex items-center gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                void save();
              }}
            >
              <label
                htmlFor={nameId}
                className="sr-only"
              >
                {m.saved_name_label()}
              </label>
              <Input
                id={nameId}
                value={name}
                maxLength={60}
                autoFocus
                placeholder={m.saved_name_label()}
                className="h-8"
                onChange={(event) => {
                  setName(event.target.value);
                }}
              />
              <Button
                type="submit"
                size="sm"
                disabled={name.trim() === ""}
              >
                {m.saved_save()}
              </Button>
            </form>
          ) : (
            <Button
              variant="outline"
              size="sm"
              className="w-fit"
              onClick={() => {
                setName(search.q);
                setNaming(true);
              }}
            >
              {m.saved_save_current()}
            </Button>
          )}
          {error ? (
            <p
              role="alert"
              className="text-sm text-destructive"
            >
              {error}
            </p>
          ) : null}
        </>
      )}
    </section>
  );
}
