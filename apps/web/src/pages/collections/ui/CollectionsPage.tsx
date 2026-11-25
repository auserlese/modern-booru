import { useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";

import { useAccount } from "@/entities/account";
import { collectionsKey, createCollection, useCollections } from "@/entities/collection";
import type { Collection } from "@/shared/api";
import { m } from "@/shared/i18n";
import { describeError } from "@/shared/ui/components/describe-error";
import { EmptyState } from "@/shared/ui/components/EmptyState";
import { ErrorState } from "@/shared/ui/components/ErrorState";
import { Spinner } from "@/shared/ui/components/Spinner";
import { Button } from "@/shared/ui/primitives/button";
import { Input } from "@/shared/ui/primitives/input";
import { AppHeader } from "@/widgets/app-header";

import { collectionTitle } from "../model/collection-title";
import { LoginNeeded } from "./LoginNeeded";
import { AppLink } from "@/shared/ui/components/app-link";

function Cover({ collection }: { collection: Collection }) {
  return (
    <div className="grid aspect-[4/3] grid-cols-2 grid-rows-2 gap-0.5 overflow-hidden rounded-lg bg-muted">
      {collection.covers.map((cover) => (
        <img
          key={cover.url}
          src={cover.url}
          alt=""
          loading="lazy"
          className="size-full object-cover"
        />
      ))}
    </div>
  );
}

function NewCollection() {
  const client = useQueryClient();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const id = useId();

  const submit = async () => {
    const trimmed = name.trim();

    if (trimmed === "") {
      return;
    }

    setError(null);

    try {
      await createCollection(trimmed);
      setName("");
      await client.invalidateQueries({ queryKey: collectionsKey });
    } catch (failure) {
      setError(describeError(failure, ""));
    }
  };

  return (
    <form
      className="flex max-w-md items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <label
        htmlFor={id}
        className="sr-only"
      >
        {m.collections_new_label()}
      </label>
      <Input
        id={id}
        value={name}
        maxLength={60}
        placeholder={m.collections_new_placeholder()}
        aria-invalid={error !== null}
        onChange={(event) => {
          setName(event.target.value);
        }}
      />
      <Button
        type="submit"
        disabled={name.trim() === ""}
      >
        {m.collections_create()}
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
  );
}

export function CollectionsPage() {
  const { account, isPending } = useAccount();
  const collections = useCollections(account !== null);

  return (
    <div className="mx-auto max-w-[1800px] px-4">
      <AppHeader />
      <main className="flex flex-col gap-4 py-4">
        <h1 className="text-lg font-medium">{m.collections_title()}</h1>
        {isPending ? (
          <Spinner label={m.picker_loading()} />
        ) : !account ? (
          <LoginNeeded />
        ) : collections.isError ? (
          <ErrorState
            error={collections.error}
            sourceName="Nocturne"
            onRetry={() => void collections.refetch()}
          />
        ) : !collections.data ? (
          <Spinner label={m.picker_loading()} />
        ) : (
          <>
            <NewCollection />
            {collections.data.items.length === 0 ? (
              <EmptyState
                title={m.collections_empty_title()}
                body={m.collections_empty_body()}
              />
            ) : (
              <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
                {collections.data.items.map((collection) => (
                  <li key={collection.id}>
                    <AppLink
                      to={`/collections/${collection.kind === "favorites" ? "favorites" : collection.id}`}
                      className="flex flex-col gap-2 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Cover collection={collection} />
                      <span className="truncate text-sm font-medium">
                        {collectionTitle(collection)}
                      </span>
                      <span className="font-mono text-xs text-muted-foreground">
                        {m.collection_count({ count: collection.itemCount })}
                      </span>
                    </AppLink>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </main>
    </div>
  );
}
