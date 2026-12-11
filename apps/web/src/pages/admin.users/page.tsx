import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { LuSearch, LuX } from "react-icons/lu";
import { Outlet, useSearchParams } from "react-router";

import { adminRoute, rolesQuery, SectionGate, useAdminOutlet, usersQuery } from "~/entities/admin";
import { m } from "~/shared/i18n";
import { pageMeta } from "~/shared/lib/page-meta";
import { useDebounced } from "~/shared/lib/use-debounced";
import { EmptyState } from "~/shared/ui/components/EmptyState";
import { ErrorState } from "~/shared/ui/components/ErrorState";
import { Button } from "~/shared/ui/primitives/button";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "~/shared/ui/primitives/input-group";
import { Skeleton } from "~/shared/ui/primitives/skeleton";

import { UsersTable } from "./ui/UsersTable";

const queryOf = (request: Request) => new URL(request.url).searchParams.get("q")?.trim() ?? "";

const route = adminRoute("users", (client, { request }) =>
  Promise.all([client.prefetchInfiniteQuery(usersQuery(queryOf(request))), client.prefetchQuery(rolesQuery)])
);

export const loader = route.loader;
export const clientLoader = route.clientLoader;

export const meta = () => pageMeta(m.admin_nav_users(), { noindex: true });

const SKELETON_ROWS = ["a", "b", "c", "d", "e", "f", "g", "h"];

function UsersSkeleton() {
  return (
    <div
      aria-busy
      aria-label={m.admin_loading()}
      className="flex flex-col"
    >
      {SKELETON_ROWS.map((row) => (
        <div
          key={row}
          className="flex items-center gap-4 border-b py-3"
        >
          <Skeleton className="size-8 rounded-full" />
          <div className="flex w-56 flex-col gap-1.5">
            <Skeleton className="h-3.5 w-28" />
            <Skeleton className="h-3 w-40" />
          </div>
          <Skeleton className="h-6 w-20" />
          <Skeleton className="ml-auto h-3 w-16 max-md:hidden" />
        </div>
      ))}
    </div>
  );
}

function UsersResults({ q, onClear }: { q: string; onClear: () => void }) {
  const users = useInfiniteQuery(usersQuery(q));
  const roles = useQuery(rolesQuery);

  if (users.isPending) {
    return <UsersSkeleton />;
  }

  if (users.isLoadingError) {
    return (
      <ErrorState
        error={users.error}
        sourceName=""
        onRetry={() => void users.refetch()}
      />
    );
  }

  const items = users.data.pages.flatMap((page) => page.items);
  const total = users.data.pages.at(-1)?.total ?? items.length;

  if (items.length === 0) {
    return q ? (
      <div className="flex flex-col items-center gap-3">
        <EmptyState
          title={m.admin_users_none_match({ q })}
          body={m.admin_users_none_match_body()}
        />
        <Button
          variant="outline"
          onClick={onClear}
          className="-mt-12 pointer-coarse:h-11"
        >
          {m.admin_users_clear()}
        </Button>
      </div>
    ) : (
      <EmptyState
        title={m.admin_users_empty()}
        body={m.admin_users_empty_body()}
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="font-mono text-[11px] text-subtle tabular-nums">
        {m.admin_users_count({ shown: items.length, total })}
      </p>
      <UsersTable
        users={items}
        roles={roles.data ?? []}
        search={q}
      />
      {users.hasNextPage ? (
        <Button
          variant="outline"
          onClick={() => void users.fetchNextPage()}
          disabled={users.isFetchingNextPage}
          className="self-center pointer-coarse:h-11"
        >
          {users.isFetchingNextPage
            ? m.admin_loading()
            : users.isFetchNextPageError
              ? m.grid_retry_more()
              : m.admin_show_more()}
        </Button>
      ) : null}
    </div>
  );
}

function UsersScreen() {
  const [params, setParams] = useSearchParams();
  const q = params.get("q")?.trim() ?? "";
  const [text, setText] = useState(q);
  const debounced = useDebounced(text.trim(), 250);

  useEffect(() => {
    if (debounced === q) {
      return;
    }

    setParams(
      (current) => {
        const next = new URLSearchParams(current);

        if (debounced) {
          next.set("q", debounced);
        } else {
          next.delete("q");
        }

        return next;
      },
      { replace: true, preventScrollReset: true }
    );
  }, [debounced, q, setParams]);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 className="text-base font-semibold">{m.admin_nav_users()}</h2>
          <p className="max-w-prose text-[13px] text-pretty text-muted-foreground">{m.admin_users_intro()}</p>
        </div>
        <InputGroup
          size="md"
          className="w-full sm:w-80"
        >
          <InputGroupAddon>
            <LuSearch aria-hidden />
          </InputGroupAddon>
          <InputGroupInput
            type="search"
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder={m.admin_users_search()}
            aria-label={m.admin_users_search()}
            enterKeyHint="search"
            autoComplete="off"
          />
          {text ? (
            <InputGroupAddon align="inline-end">
              <InputGroupButton
                size="icon-xs"
                aria-label={m.admin_users_clear()}
                onClick={() => setText("")}
                className="pointer-coarse:size-9"
              >
                <LuX />
              </InputGroupButton>
            </InputGroupAddon>
          ) : null}
        </InputGroup>
      </div>
      <UsersResults
        q={q}
        onClear={() => setText("")}
      />
    </div>
  );
}

/** Every Account, searchable, with the roles it holds; one opens in a panel to change them. */
export default function AdminUsersPage() {
  const context = useAdminOutlet();

  return (
    <SectionGate
      section="users"
      skeleton={<UsersSkeleton />}
    >
      <UsersScreen />
      <Outlet context={context} />
    </SectionGate>
  );
}
