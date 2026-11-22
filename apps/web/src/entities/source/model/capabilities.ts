import type { Capability } from "@/shared/api";
import { m } from "@/shared/i18n";

/** Every Capability the UI knows. Actions render from this list, disabled when the Source lacks one. */
export const capabilityOrder = [
  "favorite",
  "vote",
  "comment",
  "notes",
  "pools",
  "similar",
  "reverse_search",
] as const satisfies readonly Capability[];

export const capabilityLabel: Record<Capability, () => string> = {
  favorite: m.capability_favorite,
  vote: m.capability_vote,
  comment: m.capability_comment,
  notes: m.capability_notes,
  pools: m.capability_pools,
  similar: m.capability_similar,
  reverse_search: m.capability_reverse_search,
};
