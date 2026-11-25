import { useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";

import { useAccount } from "@/entities/account";
import {
  collectionsKey,
  createCollection,
  useCollections,
  useMemberships,
  useSetMembership,
} from "@/entities/collection";
import { m } from "@/shared/i18n";
import { Button } from "@/shared/ui/primitives/button";
import { Checkbox } from "@/shared/ui/primitives/checkbox";
import { Input } from "@/shared/ui/primitives/input";
import { AppLink } from "@/shared/ui/components/app-link";

/** Which of the Account's Collections hold this Post, with a box for each and a field for a new one. */
export function CollectionPicker({ postId }: { postId: string }) {
  const { account } = useAccount();
  const client = useQueryClient();
  const collections = useCollections(account !== null);
  const memberships = useMemberships([postId], account !== null);
  const setMembership = useSetMembership();
  const [name, setName] = useState("");
  const [failed, setFailed] = useState(false);
  const nameId = useId();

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
        <label
          htmlFor={nameId}
          className="sr-only"
        >
          {m.picker_new_label()}
        </label>
        <Input
          id={nameId}
          value={name}
          maxLength={60}
          placeholder={m.picker_new_placeholder()}
          className="h-8"
          onChange={(event) => {
            setName(event.target.value);
          }}
        />
        <Button
          type="submit"
          size="sm"
          variant="outline"
          disabled={name.trim() === ""}
        >
          {m.picker_new_create()}
        </Button>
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
