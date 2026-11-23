import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { Link, Outlet, useNavigate, useParams } from "react-router";

import { useAccount } from "@/entities/account";
import {
  FAVORITES,
  collectionItemsQuery,
  collectionsKey,
  deleteCollection,
  favoritesOf,
  renameCollection,
  useCollections,
  useSetMembership,
} from "@/entities/collection";
import { PostMedia, PostThumb, TileButton } from "@/entities/post";
import { SyncBadge } from "@/entities/post-action";
import { sourcesQuery } from "@/entities/source";
import type { CollectionItem } from "@/shared/api";
import { m } from "@/shared/i18n";
import { collectionPostHref, DEFAULT_SOURCE } from "@/shared/lib/routes";
import { describeError } from "@/shared/ui/components/describe-error";
import { EmptyState } from "@/shared/ui/components/EmptyState";
import { ErrorState } from "@/shared/ui/components/ErrorState";
import { Spinner } from "@/shared/ui/components/Spinner";
import { Button } from "@/shared/ui/primitives/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/shared/ui/primitives/dialog";
import { Input } from "@/shared/ui/primitives/input";
import { AppHeader } from "@/widgets/app-header";

import { LoginNeeded } from "./LoginNeeded";

function RemoveIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="size-4"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      aria-hidden
    >
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  );
}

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
      <RemoveIcon />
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
        <PostMedia
          post={item.post}
          variant="grid"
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
  const client = useQueryClient();
  const navigate = useNavigate();
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(title);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fieldId = useId();
  const isFavorites = id === FAVORITES;

  const save = async () => {
    setError(null);

    try {
      await renameCollection(id, name.trim());
      await client.invalidateQueries({ queryKey: collectionsKey });
      setRenaming(false);
    } catch (failure) {
      setError(describeError(failure, ""));
    }
  };

  const remove = async () => {
    await deleteCollection(id);
    await client.invalidateQueries({ queryKey: collectionsKey });
    void navigate("/collections", { replace: true });
  };

  return (
    <div className="flex flex-wrap items-center gap-3">
      <Link
        to="/collections"
        className="text-sm text-primary hover:underline"
      >
        {m.collection_back()}
      </Link>
      {renaming ? (
        <form
          className="flex items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <label
            htmlFor={fieldId}
            className="sr-only"
          >
            {m.collection_rename_label()}
          </label>
          <Input
            id={fieldId}
            value={name}
            maxLength={60}
            autoFocus
            aria-invalid={error !== null}
            onChange={(event) => {
              setName(event.target.value);
            }}
          />
          <Button
            type="submit"
            disabled={name.trim() === ""}
          >
            {m.collection_save()}
          </Button>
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
              setName(title);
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

export function CollectionPage() {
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
  const hidden = items.data?.pages.reduce((sum, page) => sum + page.hidden, 0) ?? 0;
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
                sourceName="Nocturne"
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
      <Outlet />
    </div>
  );
}
