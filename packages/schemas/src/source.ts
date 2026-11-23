import { z } from "zod";

/** Every Source the backend can read. Adding one here makes the registry in the API fail to compile until an adapter exists. */
export const sourceIdSchema = z.enum(["danbooru", "gelbooru", "e621", "yandere", "safebooru", "konachan"]);
export type SourceId = z.infer<typeof sourceIdSchema>;

/** One thing a Source can do. The UI disables, never hides, what a Source lacks. */
export const capabilitySchema = z.enum([
  "favorite",
  "vote",
  "comment",
  "notes",
  "pools",
  "similar",
  "reverse_search",
]);
export type Capability = z.infer<typeof capabilitySchema>;

export const capabilities = capabilitySchema.options;

/** Whether a Source needs a Credential to be read: `none` never, `optional` for more (account blacklist, higher limits), `required` always. */
export const sourceAuthSchema = z.enum(["none", "optional", "required"]);
export type SourceAuth = z.infer<typeof sourceAuthSchema>;

export const sourceInfoSchema = z.object({
  id: sourceIdSchema,
  name: z.string(),
  siteUrl: z.url(),
  /** The Source's host, as the UI shows it. */
  host: z.string(),
  auth: sourceAuthSchema,
  /** What the Source calls the first half of its key ("User ID", "Login"). Null when the Source has no key. */
  userLabel: z.string().nullable(),
  /** Where the user finds the key, in a sentence. Empty when `auth` is `none`. */
  hint: z.string(),
  /** What a Credential unlocks on this Source, in a phrase. Empty when `auth` is `none`. */
  perk: z.string(),
  /** Capabilities this Source supports through us right now. Anything not listed is unsupported. */
  capabilities: z.array(capabilitySchema),
  /** What the Source's own API can do, whether or not we use it yet. A Capability moves into `capabilities` when its write path ships. */
  supports: z.array(capabilitySchema),
});
export type SourceInfo = z.infer<typeof sourceInfoSchema>;

export const sourceListSchema = z.object({ items: z.array(sourceInfoSchema) });
export type SourceList = z.infer<typeof sourceListSchema>;
