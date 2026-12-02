import { sumBy } from "es-toolkit";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Outlet, useNavigate, useParams } from "react-router";
import { LuX } from "react-icons/lu";

import { useAccount } from "~/entities/account";
import {
  FAVORITES,
  collectionItemsQuery,
  favoritesOf,
  useCollections,
  useDeleteCollection,
  useRenameCollection,
  useSetMembership,
} from "~/entities/collection";
import { GridMedia, PostThumb, TileButton } from "~/entities/post";
import { SyncBadge } from "~/entities/post-action";
import { sourcesQuery } from "~/entities/source";
import type { CollectionItem } from "~/shared/api";
import { m } from "~/shared/i18n";
import { NAME_MAX, useNameForm } from "~/shared/lib/name-form";
import { collectionPostHref, DEFAULT_SOURCE } from "~/shared/lib/routes";
import { describeError } from "~/shared/ui/components/describe-error";
import { EmptyState } from "~/shared/ui/components/EmptyState";
import { ErrorState } from "~/shared/ui/components/ErrorState";
import { Spinner } from "~/shared/ui/components/Spinner";
import { Button } from "~/shared/ui/primitives/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "~/shared/ui/primitives/dialog";
import { AppHeader } from "~/widgets/app-header";
import type { PostListContext } from "~/widgets/post-detail";

import { LoginNeeded } from "~/entities/collection";
import { AppLink } from "~/shared/ui/components/app-link";
import { InputWithAction } from "~/shared/ui/components/InputWithAction";
import { pageMeta } from "~/shared/lib/page-meta";
import { routePrefetch } from "~/shared/api";

function Item({
  item,
  collectionId,
  sourceName,
  onRemove,
}: {
  item: CollectionItem;
  collectionId: string;
  sourceName: string;
  onRemove: () => void;
}) {
  const remove = (
    <TileButton
      label={m.collection_remove_item()}
      onClick={onRemove}
    >
      <LuX size={16} />
    </TileButton>
  );

  if (item.status === "live") {
    return (
      <PostThumb
        post={item.post}
        search={{ source: item.post.source, q: "", raw: false }}
        to={collectionPostHref(collectionId, item.post.id)}
        tileWidth={240}
        corner={
          <>
            {remove}
            <SyncBadge
              sync={item.sync}
              source={sourceName}
              postId={item.postId}
              label={m.capability_favorite()}
              className="absolute bottom-2 left-2 rounded-full bg-background/85 backdrop-blur"
            />
          </>
        }
      />
    );
  }

  return (
    <div
      data-testid="tombstone"
      title={m.collection_gone_hint()}
      className="group relative size-full overflow-hidden rounded-lg border bg-muted"
    >
      <div className="size-full opacity-40 grayscale">
        <GridMedia
          post={item.post}
          sizes="240px"
        />
      </div>
      <span className="absolute inset-x-0 bottom-0 bg-background/85 px-2 py-1.5 text-center font-mono text-xs">
        {m.collection_gone({ source: sourceName })}
      </span>
      {remove}
    </div>
  );
}

function Head({ id, title, itemCount }: { id: string; title: string; itemCount: number | null }) {
  const navigate = useNavigate();
  const rename = useRenameCollection();
  const destroy = useDeleteCollection();
  const [renaming, setRenaming] = useState(false);
  const { register, handleSubmit, reset, formState } = useNameForm(title);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isFavorites = id === FAVORITES;

  const save = handleSubmit(async ({ name }) => {
    setError(null);

    try {
      await rename.mutateAsync({ id, name });
      setRenaming(false);
    } catch (failure) {
      setError(describeError(failure, ""));
    }
  });

  const remove = async () => {
    await destroy.mutateAsync(id);
    void navigate("/collections", { replace: true });
  };

  return (
    <div className="flex flex-wrap items-center gap-3">
      <AppLink
        to="/collections"
        className="text-sm text-primary hover:underline"
      >
        {m.collection_back()}
      </AppLink>
      {renaming ? (
        <form
          className="flex items-center gap-2"
          onSubmit={(event) => void save(event)}
        >
          <InputWithAction
            label={m.collection_rename_label()}
            action={m.collection_save()}
            actionDisabled={!formState.isValid}
            invalid={error !== null}
            maxLength={NAME_MAX}
            autoFocus
            {...register("name")}
          />
          {error ? (
            <p
              role="alert"
              className="text-sm text-destructive"
            >
              {error}
            </p>
          ) : null}
        </form>
      ) : (
        <h1 className="text-lg font-medium">{title}</h1>
      )}
      {itemCount === null ? null : (
        <span className="font-mono text-xs text-muted-foreground">
          {m.collection_count({ count: itemCount })}
        </span>
      )}
      {isFavorites || renaming ? null : (
        <span className="ml-auto flex gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              reset({ name: title });
              setRenaming(true);
            }}
          >
            {m.collection_rename()}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setConfirming(true);
            }}
          >
            {m.collection_delete()}
          </Button>
        </span>
      )}
      <Dialog
        open={confirming}
        onOpenChange={setConfirming}
      >
        <DialogContent className="flex flex-col gap-4 p-5">
          <DialogTitle className="text-base font-medium">{m.collection_delete_title()}</DialogTitle>
          <DialogDescription className="text-muted-foreground">
            {m.collection_delete_body()}
          </DialogDescription>
          <div className="flex justify-end gap-2">
            <DialogClose render={<Button variant="outline" />}>{m.import_skip()}</DialogClose>
            <Button onClick={() => void remove()}>{m.collection_delete_confirm()}</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** The first page of the Collection. */
const route = routePrefetch(async (client, { params }) => {
  await client.prefetchInfiniteQuery({ ...collectionItemsQuery(params.id ?? ""), pages: 1 });
});

export const loader = route.loader;
export const clientLoader = route.clientLoader;

// oxlint-disable-next-line react/only-export-components -- `meta` is a React Router route module export
export const meta = () => pageMeta(m.meta_collection(), { noindex: true });

export default function CollectionPage() {
  const { id = "" } = useParams();
  const { account, isPending } = useAccount();
  const collections = useCollections(account !== null);
  const sources = useQuery(sourcesQuery);
  const items = useInfiniteQuery({ ...collectionItemsQuery(id), enabled: account !== null });
  const setMembership = useSetMembership();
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
  const list: PostListContext = {
    // A tombstone has no Post to open; only the live rows are neighbors.
    ids: rows.filter((item) => item.status === "live").map((item) => item.postId),
    hrefFor: (postId) => collectionPostHref(id, postId),
    closeTo: `/collections/${id}`,
    search: { source: DEFAULT_SOURCE, q: "", raw: false },
  };
  const sourceName = (source: string) =>
    sources.data?.items.find((item) => item.id === source)?.name ?? source;

  return (
    <div className="mx-auto max-w-[1800px] px-4">
      <AppHeader />
      <main className="flex flex-col gap-4 py-4">
        {isPending ? (
          <Spinner label={m.collection_loading()} />
        ) : !account ? (
          <LoginNeeded />
        ) : (
          <>
            <Head
              key={collection?.id ?? id}
              id={id}
              title={title}
              itemCount={collection?.itemCount ?? null}
            />
            {items.isPending ? (
              <Spinner label={m.collection_loading()} />
            ) : items.isError ? (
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
                  <EmptyState
                    title={m.collection_empty_title()}
                    body={m.collection_empty_body()}
                  />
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
                    {m.collection_load_more()}
                  </Button>
                ) : null}
              </>
            )}
          </>
        )}
      </main>
      <Outlet context={list} />
    </div>
  );
}
