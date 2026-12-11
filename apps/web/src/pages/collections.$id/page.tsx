import { sumBy } from "es-toolkit";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Outlet, useParams, useSearchParams } from "react-router";
import { toast } from "sonner";

import { useAccount } from "~/entities/account";
import {
  DEFAULT_ITEM_VIEW,
  FAVORITES,
  type ItemSort,
  LoginNeeded,
  collectionItemsQuery,
  favoritesOf,
  useBatchItems,
  useCollections,
  useCreateCollection,
  useSetMembership,
} from "~/entities/collection";
import { postActionsKey } from "~/entities/post-action";
import { sourcesQuery } from "~/entities/source";
import { routePrefetch } from "~/shared/api";
import { useCapture } from "~/shared/analytics";
import { m } from "~/shared/i18n";
import { cn } from "~/shared/lib/cn";
import { collectionPostHref, DEFAULT_SOURCE, isSourceId } from "~/shared/lib/routes";
import { pageMeta } from "~/shared/lib/page-meta";
import { Segmented } from "~/shared/ui/components/Segmented";
import { ErrorState } from "~/shared/ui/components/ErrorState";
import { AppLink } from "~/shared/ui/components/app-link";
import { Button, buttonVariants } from "~/shared/ui/primitives/button";
import { Skeleton } from "~/shared/ui/primitives/skeleton";
import { AppHeader } from "~/widgets/app-header";
import type { PostListContext } from "~/widgets/post-detail";

import { useSelection } from "./model/use-selection";
import { CollectionHead } from "./ui/CollectionHead";
import { Item } from "./ui/Item";
import { SourceFilter } from "./ui/ItemsToolbar";
import { type BatchTarget, SelectionBar } from "./ui/SelectionBar";

const viewOf = (params: URLSearchParams) => {
  const source = params.get("source");

  return {
    sort: params.get("sort") === "oldest" ? ("oldest" as const) : DEFAULT_ITEM_VIEW.sort,
    source: isSourceId(source) ? source : null,
  };
};

/** The first page of the Collection, in the order and Source the address asks for. */
const route = routePrefetch(async (client, { params, request }) => {
  const view = viewOf(new URL(request.url).searchParams);

  await client.prefetchInfiniteQuery({ ...collectionItemsQuery(params.id ?? "", view), pages: 1 });
});

export const loader = route.loader;
export const clientLoader = route.clientLoader;

// oxlint-disable-next-line react/only-export-components -- `meta` is a React Router route module export
export const meta = () => pageMeta(m.meta_collection(), { noindex: true });

function ItemsSkeleton() {
  return (
    <ul
      role="status"
      aria-label={m.collection_loading()}
      className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-6"
    >
      {Array.from({ length: 12 }, (_, index) => (
        <li
          key={index}
          className="aspect-square"
        >
          <Skeleton className="size-full rounded-lg" />
        </li>
      ))}
    </ul>
  );
}

export default function CollectionPage() {
  const { id = "" } = useParams();
  const [search, setSearch] = useSearchParams();
  const view = viewOf(search);
  const { account, isPending } = useAccount();
  const capture = useCapture();
  const collections = useCollections(account !== null);
  const sources = useQuery(sourcesQuery);
  const items = useInfiniteQuery({ ...collectionItemsQuery(id, view), enabled: account !== null });
  const setMembership = useSetMembership();
  const batch = useBatchItems();
  const client = useQueryClient();
  const createCollection = useCreateCollection();
  const collection = collections.data?.items.find(
    (item) => item.id === id || (id === FAVORITES && item.kind === "favorites")
  );
  const title =
    id === FAVORITES || collection?.kind === "favorites"
      ? m.collection_favorites()
      : (collection?.name ?? "");
  const collectionId =
    collection?.id ?? (id === FAVORITES ? favoritesOf(collections.data?.items)?.id : id);
  const rows = items.data?.pages.flatMap((page) => page.items) ?? [];
  const hidden = items.data ? sumBy(items.data.pages, (page) => page.hidden) : 0;
  const selection = useSelection(rows.map((item) => item.postId));
  const [applying, setApplying] = useState(false);
  const sourceName = (source: string) =>
    sources.data?.items.find((item) => item.id === source)?.name ?? source;
  const list: PostListContext = {
    // A tombstone has no Post to open; only the live rows are neighbors.
    ids: rows.filter((item) => item.status === "live").map((item) => item.postId),
    hrefFor: (postId) => collectionPostHref(id, postId),
    closeTo: `/collections/${id}${search.size > 0 ? `?${search.toString()}` : ""}`,
    search: { source: DEFAULT_SOURCE, q: "", raw: false },
  };

  const { active: selecting, stop: stopSelecting } = selection;

  // Escape leaves select mode, the way it closes anything else that is open.
  useEffect(() => {
    if (!selecting) {
      return undefined;
    }

    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) {
        stopSelecting();
      }
    };

    window.addEventListener("keydown", onKey);

    return () => {
      window.removeEventListener("keydown", onKey);
    };
  }, [selecting, stopSelecting]);

  const setView = (next: Partial<{ sort: ItemSort; source: string | null }>) => {
    const merged = { ...view, ...next };

    setSearch(
      (current) => {
        const params = new URLSearchParams(current);

        if (merged.sort === "oldest") {
          params.set("sort", "oldest");
        } else {
          params.delete("sort");
        }

        if (merged.source) {
          params.set("source", merged.source);
        } else {
          params.delete("source");
        }

        return params;
      },
      { replace: true, preventScrollReset: true }
    );
    selection.clear();
  };

  const nameOf = (target: string) => {
    const found = collections.data?.items.find((item) => item.id === target);

    return found?.kind === "favorites" ? m.collection_favorites() : (found?.name ?? "");
  };

  const apply = async (action: "copy" | "move", target: BatchTarget) => {
    if (!collectionId || applying) {
      return;
    }

    const postIds = selection.ids;

    setApplying(true);

    try {
      const to = "id" in target ? target.id : (await createCollection.mutateAsync(target.name)).id;
      const targetName = "id" in target ? nameOf(target.id) : target.name;
      const done = await batch.mutateAsync({ from: collectionId, action, postIds, to });

      // What Favorites holds decides the hearts on every tile, and where each push to a Source stands.
      void client.invalidateQueries({ queryKey: postActionsKey });

      capture("collection:batch_submit", { action, item_count: postIds.length });
      selection.stop();

      // Undo only when the whole batch was new to the target: otherwise it would also take back what was there.
      const undo =
        done === postIds.length
          ? {
              label: m.toast_undo(),
              onClick: () => {
                void batch
                  .mutateAsync(
                    action === "move"
                      ? { from: to, action: "move", postIds, to: collectionId }
                      : { from: to, action: "remove", postIds }
                  )
                  .catch(() => {
                    toast.error(m.collection_batch_failed());
                  });
              },
            }
          : undefined;

      // A move takes every picked post out of here; a copy counts only those new to the target.
      const shown = action === "move" ? postIds.length : done;
      const already = postIds.length - done;
      const text =
        action === "move"
          ? m.collection_moved({ count: shown, name: targetName })
          : m.collection_copied({ count: shown, name: targetName });

      toast(already > 0 ? `${text}. ${m.collection_already_there({ count: already })}` : text, {
        action: undo,
      });
    } catch {
      toast.error(m.collection_batch_failed());
    } finally {
      setApplying(false);
    }
  };

  const removeSelected = async () => {
    if (!collectionId || applying) {
      return;
    }

    const postIds = selection.ids;

    setApplying(true);

    try {
      const done = await batch.mutateAsync({ from: collectionId, action: "remove", postIds });

      void client.invalidateQueries({ queryKey: postActionsKey });

      capture("collection:batch_submit", { action: "remove", item_count: postIds.length });
      selection.stop();
      toast(m.collection_removed({ count: done }), {
        action: {
          label: m.toast_undo(),
          onClick: () => {
            void (async () => {
              try {
                for (const postId of postIds) {
                  // One by one: each add reads the Post from its Source again.
                  // oxlint-disable-next-line no-await-in-loop
                  await setMembership(postId, collectionId, true);
                }
              } catch {
                toast.error(m.collection_batch_failed());
              }
            })();
          },
        },
      });
    } catch {
      toast.error(m.collection_batch_failed());
    } finally {
      setApplying(false);
    }
  };

  const filtered = view.source !== null;

  return (
    <div className="mx-auto max-w-[1800px] px-4">
      <AppHeader />
      <main
        className={cn(
          "flex flex-col gap-4 py-4 max-[720px]:pb-20",
          selecting && "pb-28 max-[720px]:pb-48"
        )}
      >
        {isPending ? (
          <ItemsSkeleton />
        ) : !account ? (
          <LoginNeeded />
        ) : (
          <>
            <CollectionHead
              key={collection?.id ?? id}
              id={id}
              title={title}
              collection={collection}
              sourceNames={sourceName}
              canSelect={rows.length > 0 && !selecting}
              onSelect={selection.start}
              sortControl={
                rows.length > 1 || view.sort !== DEFAULT_ITEM_VIEW.sort ? (
                  <Segmented
                    label={m.collection_sort_label()}
                    value={view.sort}
                    onChange={(sort) => {
                      setView({ sort });
                      capture("collection:sort_update", { sort });
                    }}
                    options={[
                      { value: "newest", label: m.collection_sort_newest() },
                      { value: "oldest", label: m.collection_sort_oldest() },
                    ]}
                  />
                ) : undefined
              }
            />
            {collection && (collection.sources.length > 1 || filtered) ? (
              <SourceFilter
                sources={collection.sources}
                source={view.source}
                onSource={(source) => {
                  setView({ source });
                }}
                sourceNames={sourceName}
              />
            ) : null}
            {items.isPending ? (
              <ItemsSkeleton />
            ) : items.isLoadingError ? (
              <ErrorState
                error={items.error}
                sourceName="Unibooru"
                onRetry={() => void items.refetch()}
              />
            ) : (
              <>
                {hidden > 0 ? (
                  <p
                    data-testid="hidden-count"
                    className="text-xs text-muted-foreground"
                  >
                    {m.grid_hidden({ count: hidden })}
                  </p>
                ) : null}
                {rows.length === 0 ? (
                  filtered ? (
                    <div className="mx-auto flex max-w-md flex-col items-center gap-3 py-16 text-center">
                      <p className="text-base font-medium">
                        {m.collection_filter_empty({ source: sourceName(view.source ?? "") })}
                      </p>
                      <Button
                        variant="outline"
                        onClick={() => {
                          setView({ source: null });
                        }}
                      >
                        {m.collection_filter_clear()}
                      </Button>
                    </div>
                  ) : (
                    <div className="mx-auto flex max-w-md flex-col items-center gap-1.5 py-16 text-center">
                      <p className="text-base font-medium">{m.collection_empty_title()}</p>
                      <p className="text-sm text-muted-foreground">
                        {id === FAVORITES || collection?.kind === "favorites"
                          ? m.collection_empty_favorites_body()
                          : m.collection_empty_body()}
                      </p>
                      <AppLink
                        to="/"
                        className={cn(buttonVariants(), "mt-3")}
                      >
                        {m.collection_empty_cta()}
                      </AppLink>
                    </div>
                  )
                ) : (
                  <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-6">
                    {rows.map((item) => (
                      <li
                        key={item.postId}
                        className="aspect-square min-w-0"
                      >
                        <Item
                          item={item}
                          collectionId={id}
                          sourceName={sourceName(item.post.source ?? DEFAULT_SOURCE)}
                          selection={
                            selecting
                              ? {
                                  selected: selection.picked.has(item.postId),
                                  onToggle: (event) => {
                                    selection.toggle(item.postId, event.shiftKey);
                                  },
                                }
                              : undefined
                          }
                          onRemove={() => {
                            if (collectionId) {
                              void setMembership(item.postId, collectionId, false).catch(
                                () => undefined
                              );
                            }
                          }}
                        />
                      </li>
                    ))}
                  </ul>
                )}
                {items.hasNextPage ? (
                  <Button
                    variant="outline"
                    className="mx-auto"
                    disabled={items.isFetchingNextPage}
                    onClick={() => void items.fetchNextPage()}
                  >
                    {items.isFetchNextPageError ? m.grid_retry_more() : m.collection_load_more()}
                  </Button>
                ) : null}
              </>
            )}
          </>
        )}
      </main>
      {selecting ? (
        <SelectionBar
          count={selection.ids.length}
          loaded={rows.length}
          targets={(collections.data?.items ?? []).filter((item) => item.id !== collectionId)}
          busy={applying}
          onSelectAll={selection.selectAll}
          onClear={selection.clear}
          onDone={selection.stop}
          onCopy={(target) => void apply("copy", target)}
          onMove={(target) => void apply("move", target)}
          onRemove={() => void removeSelected()}
        />
      ) : null}
      <Outlet context={list} />
    </div>
  );
}
