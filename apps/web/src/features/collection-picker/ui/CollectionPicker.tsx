import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { useAccount } from "~/entities/account";
import {
  collectionsKey,
  createCollection,
  useCollections,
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

/** Which of the Account's Collections hold this Post, with a box for each and a field for a new one. */
/** `ready` is false while the Post is only the grid's copy: what the Account holds comes with the real answer. */
export function CollectionPicker({ postId, ready = true }: { postId: string; ready?: boolean }) {
  const { account } = useAccount();
  const capture = useCapture();
  const client = useQueryClient();
  const collections = useCollections(account !== null);
  const memberships = useMemberships([postId], account !== null && ready);
  const setMembership = useSetMembership();
  const { register, handleSubmit, reset, formState } = useNameForm();
  const [failed, setFailed] = useState(false);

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
  const userCollections = collections.data.items.filter((item) => item.kind === "user");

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
      const created = await createCollection(name);

      reset();
      await client.invalidateQueries({ queryKey: collectionsKey });
      await setMembership(postId, created.id, true);
      capture("collection:collection_create");
      capture("collection:item_add", { source_id: sourceOfPostId(postId) });
    } catch {
      setFailed(true);
    }
  });

  return (
    <div className="flex flex-col gap-3">
      <ul
        aria-label={m.picker_title()}
        className="flex flex-col gap-1.5"
      >
        {userCollections.map((collection) => (
          <li key={collection.id}>
            <label className="flex cursor-pointer items-center gap-2 text-sm">
              <Checkbox
                checked={held.has(collection.id)}
                onCheckedChange={(checked) => {
                  toggle(collection.id, checked);
                }}
              />
              <span className="min-w-0 flex-1 truncate">{collection.name}</span>
              <span className="font-mono text-xs text-muted-foreground">
                {collection.itemCount}
              </span>
            </label>
          </li>
        ))}
      </ul>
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
    </div>
  );
}
