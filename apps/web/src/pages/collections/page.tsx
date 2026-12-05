import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { LuPlus, LuSearch } from "react-icons/lu";

import { useAccount } from "~/entities/account";
import {
  collectionsQuery,
  type CollectionSort,
  LoginNeeded,
  sortCollections,
  useCollections,
} from "~/entities/collection";
import { sourcesQuery } from "~/entities/source";
import { routePrefetch } from "~/shared/api";
import { useCapture } from "~/shared/analytics";
import { m } from "~/shared/i18n";
import { pageMeta } from "~/shared/lib/page-meta";
import { ErrorState } from "~/shared/ui/components/ErrorState";
import { Segmented } from "~/shared/ui/components/Segmented";
import { Button } from "~/shared/ui/primitives/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "~/shared/ui/primitives/input-group";
import { Skeleton } from "~/shared/ui/primitives/skeleton";
import { AppHeader } from "~/widgets/app-header";

import { CollectionCard } from "./ui/CollectionCard";
import { FavoritesRow } from "./ui/FavoritesRow";
import { NewCollection } from "./ui/NewCollection";

/** Past this many Collections the list gets a filter box and a sort. */
const TOOLS_AFTER = 5;

/** The Collections list. */
const route = routePrefetch(async (client) => {
  await client.prefetchQuery(collectionsQuery);
});

export const loader = route.loader;
export const clientLoader = route.clientLoader;

// oxlint-disable-next-line react/only-export-components -- `meta` is a React Router route module export
export const meta = () => pageMeta(m.collections_title(), { noindex: true });

function ListSkeleton() {
  return (
    <div
      role="status"
      aria-label={m.picker_loading()}
      className="flex flex-col gap-6"
    >
      <Skeleton className="h-[88px] rounded-lg" />
      <div className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
        {Array.from({ length: 6 }, (_, index) => (
          <div
            key={index}
            className="flex flex-col gap-2"
          >
            <Skeleton className="aspect-[4/3] rounded-lg" />
            <Skeleton className="h-4 w-2/3" />
          </div>
        ))}
      </div>
    </div>
  );
}

export default function CollectionsPage() {
  const { account, isPending } = useAccount();
  const collections = useCollections(account !== null);
  const sources = useQuery(sourcesQuery);
  const capture = useCapture();
  const [sort, setSort] = useState<CollectionSort>("recent");
  const [filter, setFilter] = useState("");
  const [creating, setCreating] = useState(false);
  const all = collections.data?.items ?? [];
  const favorites = all.find((collection) => collection.kind === "favorites");
  const mine = sortCollections(
    all.filter((collection) => collection.kind === "user"),
    sort
  );
  const needle = filter.trim().toLowerCase();
  const shown = needle
    ? mine.filter((collection) => collection.name.toLowerCase().includes(needle))
    : mine;
  const total = all.reduce((sum, collection) => sum + collection.itemCount, 0);
  const sourceName = (id: string) =>
    sources.data?.items.find((source) => source.id === id)?.name ?? id;
  const ready = account !== null && collections.data !== undefined;
  // An Account with nothing of its own yet is offered the form already open, with names to start from.
  const firstTime = ready && mine.length === 0;

  return (
    <div className="mx-auto max-w-[1800px] px-4">
      <AppHeader />
      <main className="flex flex-col gap-5 py-4 max-[720px]:pb-20">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div className="flex flex-col gap-0.5">
            <h1 className="text-xl font-medium">{m.collections_title()}</h1>
            {ready ? (
              <p className="text-sm text-muted-foreground">
                {m.collections_count({ count: mine.length })} ·{" "}
                {m.collection_count({ count: total })}
              </p>
            ) : null}
          </div>
          {ready ? (
            <div className="flex flex-wrap items-center gap-2">
              {mine.length > TOOLS_AFTER ? (
                <>
                  <InputGroup
                    size="md"
                    className="w-52"
                  >
                    <InputGroupAddon align="inline-start">
                      <LuSearch size={14} />
                    </InputGroupAddon>
                    <InputGroupInput
                      aria-label={m.collections_filter_label()}
                      placeholder={m.collections_filter_placeholder()}
                      value={filter}
                      onChange={(event) => {
                        setFilter(event.target.value);
                      }}
                    />
                  </InputGroup>
                  <Segmented
                    label={m.collections_sort_label()}
                    value={sort}
                    onChange={(next) => {
                      setSort(next);
                      capture("collection:sort_update", { sort: next });
                    }}
                    options={[
                      { value: "recent", label: m.collections_sort_recent() },
                      { value: "name", label: m.collections_sort_name() },
                      { value: "size", label: m.collections_sort_size() },
                    ]}
                  />
                </>
              ) : null}
              {firstTime || creating ? null : (
                <Button
                  onClick={() => {
                    setCreating(true);
                  }}
                >
                  <LuPlus data-icon="inline-start" />
                  {m.collections_new_button()}
                </Button>
              )}
            </div>
          ) : null}
        </div>
        {isPending ? (
          <ListSkeleton />
        ) : !account ? (
          <LoginNeeded />
        ) : collections.isError ? (
          <ErrorState
            error={collections.error}
            sourceName="Unibooru"
            onRetry={() => void collections.refetch()}
          />
        ) : !collections.data ? (
          <ListSkeleton />
        ) : (
          <>
            {favorites ? <FavoritesRow collection={favorites} /> : null}
            {firstTime || creating ? (
              <section
                aria-label={m.collections_new_button()}
                className="flex flex-col gap-3"
              >
                {firstTime ? (
                  <div className="flex flex-col gap-0.5">
                    <h2 className="text-base font-medium">{m.collections_first_title()}</h2>
                    <p className="max-w-prose text-sm text-muted-foreground">
                      {m.collections_first_body()}
                    </p>
                  </div>
                ) : null}
                <NewCollection
                  suggest={firstTime}
                  onCancel={
                    firstTime
                      ? undefined
                      : () => {
                          setCreating(false);
                        }
                  }
                />
              </section>
            ) : null}
            {shown.length > 0 ? (
              <ul className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
                {shown.map((collection) => (
                  <li
                    key={collection.id}
                    className="min-w-0"
                  >
                    <CollectionCard
                      collection={collection}
                      sourceNames={sourceName}
                    />
                  </li>
                ))}
              </ul>
            ) : needle ? (
              <p className="py-10 text-center text-sm text-muted-foreground">
                {m.collections_filter_none({ query: filter.trim() })}
              </p>
            ) : null}
          </>
        )}
      </main>
    </div>
  );
}
