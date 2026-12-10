import type { NumericKey, OrderDirection, OrderField, SetKey } from "./ast";

export type MetaKey = NumericKey | SetKey;

/**
 * What one Source's search can do, as data: the compiler is the same for every Source and reads this.
 * A construct the Source lacks is applied locally when the fetched Post carries the data, else it is an error.
 */
export type QueryCapabilities = {
  /** Most terms the Source accepts from a reader without a Credential, or null for no limit. */
  tagLimit: number | null;
  /** The limit once the reader has a Credential, when it differs: `null` for none. Absent means the same as `tagLimit`. */
  credentialTagLimit?: number | null;
  /**
   * Who handles terms past `tagLimit`. `source`: the Source enforces its own limit, which depends on the account
   * level and exempts some metatags, so every term it can take is sent and its refusal comes back as
   * `tag_limit_exceeded`; we never filter around it (that would hand a reader what Danbooru keeps for Gold).
   * `local`: the Source documents no limit and `tagLimit` is our guess, so terms past it are filtered here and a
   * wrong guess costs requests, not searches. Either way `tagLimit` is the budget for searches we write ourselves.
   */
  overLimit: "source" | "local";
  /** Metatags that do not count against `tagLimit`. Every tag, wildcard, `-` and `~` term counts. */
  freeMetatags: readonly MetaKey[];
  /** The Source's own spelling of each metatag it can evaluate. A missing key means it cannot. */
  metatags: Readonly<Partial<Record<MetaKey, string>>>;
  /** The Source's spelling of each order it can produce. A missing order cannot be done locally either. */
  orders: Readonly<Partial<Record<OrderField, Readonly<Partial<Record<OrderDirection, string>>>>>>;
  /** Whether the Source understands `~tag` groups. */
  or: boolean;
  wildcards: boolean;
  /** Spelling of the order metatag, `order:` unless the Source says otherwise (`sort:` on Gelbooru). */
  orderPrefix?: string;
  /** False when a `~` term with a wildcard is taken as a literal tag (e621), so the pair must be decided here. */
  orWildcards?: boolean;
  /**
   * How the Source spells and combines ratings. Absent means Danbooru's way: our letters, a comma list in one
   * term. A rating we have no spelling for does not exist on the Source: a required one matches nothing and
   * an excluded one excludes nothing, both decided locally.
   */
  rating?: {
    values: Readonly<Partial<Record<"g" | "s" | "q" | "e", string>>>;
    /** Whether `rating:a,b` means either. When not, a set is sent as exclusions of the other ratings. */
    list: boolean;
  };
};

/** The capabilities a reader gets: with a Credential, the Source's own (usually higher) tag limit applies. */
export function capabilitiesFor(caps: QueryCapabilities, hasCredential: boolean): QueryCapabilities {
  return hasCredential && caps.credentialTagLimit !== undefined ? { ...caps, tagLimit: caps.credentialTagLimit } : caps;
}
