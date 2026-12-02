import { useState } from "react";

import { useAccount } from "~/entities/account";
import { collectionsQuery, useCollections, useCreateCollection } from "~/entities/collection";
import type { Collection } from "~/shared/api";
import { m } from "~/shared/i18n";
import { NAME_MAX, useNameForm } from "~/shared/lib/name-form";
import { describeError } from "~/shared/ui/components/describe-error";
import { EmptyState } from "~/shared/ui/components/EmptyState";
import { ErrorState } from "~/shared/ui/components/ErrorState";
import { Spinner } from "~/shared/ui/components/Spinner";
import { AppHeader } from "~/widgets/app-header";

import { collectionTitle } from "./model/collection-title";
import { LoginNeeded } from "~/entities/collection";
import { AppLink } from "~/shared/ui/components/app-link";
import { InputWithAction } from "~/shared/ui/components/InputWithAction";
import { pageMeta } from "~/shared/lib/page-meta";
import { routePrefetch } from "~/shared/api";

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
  const create = useCreateCollection();
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, reset, formState } = useNameForm();

  const submit = handleSubmit(async ({ name }) => {
    setError(null);

    try {
      await create.mutateAsync(name);
      reset();
    } catch (failure) {
      setError(describeError(failure, ""));
    }
  });

  return (
    <form
      className="flex max-w-md items-center gap-2"
      onSubmit={(event) => void submit(event)}
    >
      <InputWithAction
        label={m.collections_new_label()}
        action={m.collections_create()}
        actionDisabled={!formState.isValid}
        invalid={error !== null}
        maxLength={NAME_MAX}
        placeholder={m.collections_new_placeholder()}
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
  );
}

/** The Collections list. */
const route = routePrefetch(async (client) => {
  await client.prefetchQuery(collectionsQuery);
});

export const loader = route.loader;
export const clientLoader = route.clientLoader;

// oxlint-disable-next-line react/only-export-components -- `meta` is a React Router route module export
export const meta = () => pageMeta(m.collections_title(), { noindex: true });

export default function CollectionsPage() {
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
            sourceName="Unibooru"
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
