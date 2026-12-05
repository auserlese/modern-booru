import { useState } from "react";
import { LuSearch } from "react-icons/lu";

import { useAccount } from "~/entities/account";
import {
  sortCollections,
  useCollections,
  useCreateCollection,
  useMemberships,
  useSetMembership,
} from "~/entities/collection";
import { useCapture } from "~/shared/analytics";
import { sourceOfPostId } from "~/shared/lib/routes";
import { m } from "~/shared/i18n";
import { NAME_MAX, useNameForm } from "~/shared/lib/name-form";
import { Checkbox } from "~/shared/ui/primitives/checkbox";
import { AppLink } from "~/shared/ui/components/app-link";
import { InputWithAction } from "~/shared/ui/components/InputWithAction";
import { InputGroup, InputGroupAddon, InputGroupInput } from "~/shared/ui/primitives/input-group";

/** Past this many Collections the list gets a filter box. */
const FILTER_AFTER = 6;

/**
 * Which of the Account's Collections hold this Post, with a box for each (the most recently added to first) and a
 * field for a new one. `ready` is false while the Post is only the grid's copy: what the Account holds comes with
 * the real answer.
 */
export function CollectionPicker({ postId, ready = true }: { postId: string; ready?: boolean }) {
  const { account } = useAccount();
  const capture = useCapture();
  const createCollection = useCreateCollection();
  const collections = useCollections(account !== null);
  const memberships = useMemberships([postId], account !== null && ready);
  const setMembership = useSetMembership();
  const { register, handleSubmit, reset, formState } = useNameForm();
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useState("");

  if (!account) {
    return (
      <p className="text-sm text-muted-foreground">
        <AppLink
          to="/login"
          className="text-primary hover:underline"
        >
          {m.picker_login()}
        </AppLink>
      </p>
    );
  }

  if (!collections.data) {
    return <p className="text-sm text-muted-foreground">{m.picker_loading()}</p>;
  }

  const held = new Set(memberships.get(postId) ?? []);
  const userCollections = sortCollections(
    collections.data.items.filter((item) => item.kind === "user"),
    "recent"
  );
  const needle = filter.trim().toLowerCase();
  const shown = needle
    ? userCollections.filter((item) => item.name.toLowerCase().includes(needle))
    : userCollections;

  const toggle = (collectionId: string, member: boolean) => {
    setFailed(false);
    setMembership(postId, collectionId, member)
      .then(() => {
        capture(member ? "collection:item_add" : "collection:item_remove", {
          source_id: sourceOfPostId(postId),
        });
      })
      .catch(() => {
        setFailed(true);
      });
  };

  const createAndAdd = handleSubmit(async ({ name }) => {
    setFailed(false);

    try {
      const created = await createCollection.mutateAsync(name);

      reset();
      await setMembership(postId, created.id, true);
      capture("collection:collection_create");
      capture("collection:item_add", { source_id: sourceOfPostId(postId) });
    } catch {
      setFailed(true);
    }
  });

  return (
    <div className="flex flex-col gap-3">
      {userCollections.length > FILTER_AFTER ? (
        <InputGroup size="md">
          <InputGroupAddon align="inline-start">
            <LuSearch size={14} />
          </InputGroupAddon>
          <InputGroupInput
            aria-label={m.targets_filter_label()}
            placeholder={m.targets_filter_placeholder()}
            value={filter}
            onChange={(event) => {
              setFilter(event.target.value);
            }}
          />
        </InputGroup>
      ) : null}
      {userCollections.length === 0 ? (
        <p className="text-sm text-muted-foreground">{m.picker_empty()}</p>
      ) : (
        <ul
          aria-label={m.picker_title()}
          className="flex max-h-52 flex-col gap-0.5 overflow-y-auto overscroll-contain"
        >
          {shown.map((collection) => (
            <li key={collection.id}>
              <label className="flex min-h-8 cursor-pointer items-center gap-2 rounded-md px-1 text-sm hover:bg-muted pointer-coarse:min-h-11">
                <Checkbox
                  checked={held.has(collection.id)}
                  onCheckedChange={(checked) => {
                    toggle(collection.id, checked);
                  }}
                />
                <span className="min-w-0 flex-1 truncate">{collection.name}</span>
                <span className="font-mono text-xs text-muted-foreground tabular-nums">
                  {collection.itemCount}
                </span>
              </label>
            </li>
          ))}
          {shown.length === 0 ? (
            <li className="px-1 py-1 text-sm text-muted-foreground">{m.targets_none()}</li>
          ) : null}
        </ul>
      )}
      <form
        className="flex items-end gap-2"
        onSubmit={(event) => void createAndAdd(event)}
      >
        <InputWithAction
          label={m.picker_new_label()}
          action={m.picker_new_create()}
          actionDisabled={!formState.isValid}
          maxLength={NAME_MAX}
          placeholder={m.picker_new_placeholder()}
          {...register("name")}
        />
      </form>
      {failed ? (
        <p
          role="alert"
          className="text-sm text-destructive"
        >
          {m.picker_failed()}
        </p>
      ) : null}
      <AppLink
        to="/collections"
        className="w-fit text-xs text-muted-foreground hover:text-foreground hover:underline"
      >
        {m.picker_manage()}
      </AppLink>
    </div>
  );
}
