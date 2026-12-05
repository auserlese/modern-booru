import {
  infiniteQueryOptions,
  type InfiniteData,
  queryOptions,
  type QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { abilityFromRules, type AppAbility } from "@unibooru/schemas";

import { inMilliseconds, TIME_UNIT } from "~/shared/lib/duration";

import { AdminError } from "../api/admin-error";
import * as api from "../api/admin-api";
import type { AdminUser, GrantInput, RoleAssignment, SettingChange, SettingState, UsersPage } from "../api/contract";
import { withStepUp } from "./step-up";

const MINUTE = inMilliseconds(1, TIME_UNIT.MINUTE);

const firstCursor = (): string | null => null;

export const adminKeys = {
  settings: ["admin", "settings"] as const,
  roles: ["admin", "roles"] as const,
  users: ["admin", "users"] as const,
  user: (username: string) => ["admin", "user", username] as const,
  audit: ["admin", "audit"] as const,
};

/**
 * `/me` under the key `entities/account` gives it, so both read one cached answer. An entity may not import another,
 * so the query is declared here as well, with the same key, schema and lifetime.
 */
export const viewerQuery = queryOptions({
  queryKey: ["me"],
  queryFn: ({ signal }) => api.getMe({ signal }),
  staleTime: 5 * MINUTE,
});

export const NO_ABILITY: AppAbility = abilityFromRules([]);

const abilityOf = (me: Awaited<ReturnType<typeof api.getMe>>): AppAbility =>
  me.permissions ? abilityFromRules(me.permissions.rules) : NO_ABILITY;

export const settingsQuery = queryOptions({
  queryKey: adminKeys.settings,
  queryFn: ({ signal }) => api.getSettings({ signal }),
  select: (data) => data.items,
});

export const rolesQuery = queryOptions({
  queryKey: adminKeys.roles,
  queryFn: ({ signal }) => api.getRoles({ signal }),
  staleTime: 5 * MINUTE,
  select: (data) => data.items,
});

export const usersQuery = (q: string) =>
  infiniteQueryOptions({
    queryKey: [...adminKeys.users, q],
    queryFn: ({ signal, pageParam }) => api.getUsers({ q, page: pageParam, signal }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page * last.pageSize < last.total ? last.page + 1 : undefined),
  });

/** One Account by its username. The API lists, it does not fetch one, so this searches and keeps the exact match. */
export const userQuery = (username: string) =>
  queryOptions({
    queryKey: adminKeys.user(username),
    queryFn: async ({ signal }) => {
      const page = await api.getUsers({ q: username, page: 1, pageSize: 100, signal });
      const user = page.items.find((item) => item.username === username);

      if (!user) {
        throw new AdminError(404, "Not Found", { code: "not_found", message: "No such Account." });
      }

      return user;
    },
  });

export const auditQuery = (filters: { actor: string; action: string }) =>
  infiniteQueryOptions({
    queryKey: [...adminKeys.audit, filters],
    queryFn: ({ signal, pageParam }) => api.getAudit({ ...filters, cursor: pageParam ?? undefined, signal }),
    initialPageParam: firstCursor(),
    getNextPageParam: (last) => last.nextCursor,
  });

/** The viewer's ability from the rules `/me` carries: the very one the server enforces. The UI hides; the server decides. */
export function useAdminAbility({ enabled = true }: { enabled?: boolean } = {}): {
  ability: AppAbility;
  isPending: boolean;
} {
  const { data, isPending } = useQuery({ ...viewerQuery, enabled, select: abilityOf });

  return { ability: data ?? NO_ABILITY, isPending };
}

/** The viewer's ability for a loader deciding before anything renders. */
export async function loadAbility(client: QueryClient): Promise<AppAbility> {
  try {
    return abilityOf(await client.ensureQueryData(viewerQuery));
  } catch {
    return NO_ABILITY;
  }
}

/** A username for an Account id the cache has seen, for "granted by" lines; the API sends ids. */
export function useUsernames(): (id: string | null) => string | null {
  const client = useQueryClient();
  const names = new Map<string, string>();

  for (const [, data] of client.getQueriesData<InfiniteData<UsersPage>>({ queryKey: adminKeys.users })) {
    for (const user of data?.pages.flatMap((page) => page.items) ?? []) {
      names.set(user.id, user.username);
    }
  }

  return (id) => (id === null ? null : (names.get(id) ?? null));
}

function storeUser(client: QueryClient, user: AdminUser) {
  client.setQueryData(adminKeys.user(user.username), user);
  client.setQueriesData<InfiniteData<UsersPage>>({ queryKey: adminKeys.users }, (data) =>
    data
      ? {
          ...data,
          pages: data.pages.map((page) => ({
            ...page,
            items: page.items.map((item) => (item.id === user.id ? user : item)),
          })),
        }
      : data
  );
}

/** A settings change that failed, naming the key it failed on and what was saved before it. */
export class SettingSaveFailed extends Error {
  readonly key: SettingState["key"];
  readonly saved: SettingState[];

  constructor(key: SettingState["key"], saved: SettingState[], cause: unknown) {
    super(`Saving ${key} failed.`, { cause });
    this.name = "SettingSaveFailed";
    this.key = key;
    this.saved = saved;
  }
}

/** Saves each changed setting in turn, each against the version it was read at. */
export function useSaveSettings() {
  const client = useQueryClient();

  return useMutation({
    mutationFn: async (changes: SettingChange[]) => {
      const saved: SettingState[] = [];

      for (const change of changes) {
        try {
          // oxlint-disable-next-line no-await-in-loop -- one at a time: a step-up prompt or a refusal stops the rest
          saved.push(await withStepUp(() => api.putSetting(change)));
        } catch (error: unknown) {
          throw new SettingSaveFailed(change.key, saved, error);
        }
      }

      return saved;
    },
    onSettled: () => {
      void client.invalidateQueries({ queryKey: adminKeys.settings });
      void client.invalidateQueries({ queryKey: adminKeys.audit });
    },
  });
}

function useUserMutation<TInput>(run: (input: TInput) => Promise<AdminUser>) {
  const client = useQueryClient();

  return useMutation({
    mutationFn: (input: TInput) => withStepUp(() => run(input)),
    onSuccess: (user) => {
      storeUser(client, user);
      void client.invalidateQueries({ queryKey: adminKeys.roles });
      void client.invalidateQueries({ queryKey: adminKeys.audit });
    },
  });
}

export const useAssignRole = (id: string) =>
  useUserMutation(({ role, ...assignment }: RoleAssignment & { role: string }) => api.assignRole(id, role, assignment));

export const useRevokeRole = (id: string) => useUserMutation((role: string) => api.revokeRole(id, role));

export const useGrantPermission = (id: string) => useUserMutation((grant: GrantInput) => api.grantPermission(id, grant));

export const useRevokePermission = (id: string) =>
  useUserMutation((permission: string) => api.revokePermission(id, permission));
