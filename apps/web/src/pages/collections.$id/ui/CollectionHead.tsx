import { useState } from "react";
import { useNavigate } from "react-router";
import { LuChevronLeft, LuEllipsis, LuListChecks, LuPencil, LuTrash2 } from "react-icons/lu";

import { FAVORITES, useDeleteCollection, useRenameCollection } from "~/entities/collection";
import type { Collection } from "~/shared/api";
import { m } from "~/shared/i18n";
import { formatAgo } from "~/shared/lib/format";
import { NAME_MAX, useNameForm } from "~/shared/lib/name-form";
import { AppLink } from "~/shared/ui/components/app-link";
import { describeError } from "~/shared/ui/components/describe-error";
import { InputWithAction } from "~/shared/ui/components/InputWithAction";
import { Button } from "~/shared/ui/primitives/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "~/shared/ui/primitives/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/shared/ui/primitives/dropdown-menu";

/**
 * The top of a Collection: the way back, its name (renamed in place), what it holds, and its actions. Favorites has
 * no rename or delete; it says what makes it different instead.
 */
export function CollectionHead({
  id,
  title,
  collection,
  sourceNames,
  canSelect,
  onSelect,
  sortControl,
}: {
  id: string;
  title: string;
  collection: Collection | undefined;
  sourceNames: (id: string) => string;
  canSelect: boolean;
  onSelect: () => void;
  /** The order of the posts, shown beside the actions. */
  sortControl?: React.ReactNode;
}) {
  const navigate = useNavigate();
  const rename = useRenameCollection();
  const destroy = useDeleteCollection();
  const [renaming, setRenaming] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, reset, formState } = useNameForm(title);
  const isFavorites = id === FAVORITES || collection?.kind === "favorites";

  const save = handleSubmit(async ({ name }) => {
    setError(null);

    try {
      await rename.mutateAsync({ id: collection?.id ?? id, name });
      setRenaming(false);
    } catch (failure) {
      setError(describeError(failure, ""));
    }
  });

  const remove = async () => {
    await destroy.mutateAsync(collection?.id ?? id);
    void navigate("/collections", { replace: true });
  };

  const facts = [
    collection ? m.collection_count({ count: collection.itemCount }) : null,
    collection && collection.sources.length > 0
      ? collection.sources.map(sourceNames).join(" · ")
      : null,
    collection?.lastAddedAt
      ? m.collection_updated({ when: formatAgo(collection.lastAddedAt) })
      : null,
  ].filter((fact) => fact !== null);

  return (
    <div className="flex flex-col gap-3">
      <AppLink
        to="/collections"
        className="inline-flex w-fit items-center gap-1 rounded-sm text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      >
        <LuChevronLeft size={16} />
        {m.collection_back()}
      </AppLink>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="flex min-w-0 flex-col gap-1">
          {renaming ? (
            <form
              className="flex flex-wrap items-center gap-2"
              onSubmit={(event) => void save(event)}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.stopPropagation();
                  setRenaming(false);
                }
              }}
            >
              <InputWithAction
                label={m.collection_rename_label()}
                action={m.collection_save()}
                actionDisabled={!formState.isValid}
                invalid={error !== null}
                maxLength={NAME_MAX}
                autoFocus
                className="min-w-64"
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
            <h1 className="min-w-0 text-xl font-medium break-words">{title}</h1>
          )}
          {facts.length > 0 ? (
            <p className="text-sm text-muted-foreground tabular-nums">{facts.join(" · ")}</p>
          ) : null}
          {isFavorites ? (
            <p className="max-w-prose text-sm text-muted-foreground">
              {m.collection_favorites_note()}
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {sortControl}
          <Button
            variant="outline"
            disabled={!canSelect}
            onClick={onSelect}
          >
            <LuListChecks data-icon="inline-start" />
            {m.collection_select()}
          </Button>
          {isFavorites || !collection ? null : (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label={m.collection_more()}
                  />
                }
              >
                <LuEllipsis />
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                className="min-w-40"
              >
                <DropdownMenuItem
                  onClick={() => {
                    reset({ name: title });
                    setError(null);
                    setRenaming(true);
                  }}
                >
                  <LuPencil />
                  {m.collection_rename()}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  variant="destructive"
                  onClick={() => {
                    setConfirming(true);
                  }}
                >
                  <LuTrash2 />
                  {m.collection_delete()}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>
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
            <Button
              variant="destructive"
              disabled={destroy.isPending}
              onClick={() => void remove()}
            >
              {m.collection_delete_confirm()}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
