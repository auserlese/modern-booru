import type { NumericKey, OrderDirection, OrderField, SetKey } from "./ast";

export type MetaKey = NumericKey | SetKey;

/**
 * What one Source's search can do, as data: the compiler is the same for every Source and reads this.
 * A construct the Source lacks is applied locally when the fetched Post carries the data, else it is an error.
 */
export type QueryCapabilities = {
  /** Most terms the Source accepts from a reader without a Credential, or null for no limit. */
  tagLimit: number | null;
  /** Metatags that do not count against `tagLimit`. Every tag, wildcard, `-` and `~` term counts. */
  freeMetatags: readonly MetaKey[];
  /** The Source's own spelling of each metatag it can evaluate. A missing key means it cannot. */
  metatags: Readonly<Partial<Record<MetaKey, string>>>;
  /** The Source's spelling of each order it can produce. A missing order cannot be done locally either. */
  orders: Readonly<Partial<Record<OrderField, Readonly<Partial<Record<OrderDirection, string>>>>>>;
  /** Whether the Source understands `~tag` groups. */
  or: boolean;
  wildcards: boolean;
};
