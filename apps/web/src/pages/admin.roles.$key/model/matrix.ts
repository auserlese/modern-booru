import type { PermissionEntry } from "@unibooru/schemas";

import type { Conditions, Role } from "~/entities/admin";

export type Cell = "none" | "allow" | "deny";

const ruleFor = (role: Role, entry: PermissionEntry) => role.permissions.find((rule) => rule.permission === entry.key);

export const cellOf = (role: Role, entry: PermissionEntry): Cell => ruleFor(role, entry)?.effect ?? "none";

/** The conditions a rule carries, shown as they are. */
export const conditionsOf = (role: Role, entry: PermissionEntry): Conditions | null =>
  ruleFor(role, entry)?.conditions ?? null;

/** Rows of the matrix: each resource once, in catalog order, with its entries; columns are every action in use. */
export function matrixOf(catalog: readonly PermissionEntry[]) {
  const actions: string[] = [...new Set(catalog.map((entry) => entry.action))];
  const resources = new Map<string, PermissionEntry[]>();

  for (const entry of catalog) {
    resources.set(entry.resource, [...(resources.get(entry.resource) ?? []), entry]);
  }

  return { actions, resources: [...resources] };
}
