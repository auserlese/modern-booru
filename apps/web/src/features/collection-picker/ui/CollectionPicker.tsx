import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { useAccount } from "@/entities/account";
import {
  collectionsKey,
  createCollection,
  useCollections,
  useMemberships,
  useSetMembership,
} from "@/entities/collection";
import { m } from "@/shared/i18n";
import { Checkbox } from "@/shared/ui/primitives/checkbox";
import { AppLink } from "@/shared/ui/components/app-link";
import { InputWithAction } from "@/shared/ui/components/InputWithAction";

/** Which of the Account's Collections hold this Post, with a box for each and a field for a new one. */
/** `ready` is false while the Post is only the grid's copy: what the Account holds comes with the real answer. */
export function CollectionPicker({ postId, ready = true }: { postId: string; ready?: boolean }) {
  const { account } = useAccount();
  const client = useQueryClient();
  const collections = useCollections(account !== null);
  const memberships = useMemberships([postId], account !== null && ready);
  const setMembership = useSetMembership();
  const [name, setName] = useState("");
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
    setMembership(postId, collectionId, member).catch(() => {
      setFailed(true);
    });
  };

  const createAndAdd = async () => {
    const trimmed = name.trim();

    if (trimmed === "") {
      return;
    }

    setFailed(false);

    try {
      const created = await createCollection(trimmed);

      setName("");
      await client.invalidateQueries({ queryKey: collectionsKey });
      await setMembership(postId, created.id, true);
    } catch {
      setFailed(true);
    }
  };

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
        onSubmit={(event) => {
          event.preventDefault();
          void createAndAdd();
        }}
      >
        <InputWithAction
          label={m.picker_new_label()}
          action={m.picker_new_create()}
          actionDisabled={name.trim() === ""}
          value={name}
          maxLength={60}
          placeholder={m.picker_new_placeholder()}
          onChange={(event) => {
            setName(event.target.value);
          }}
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
