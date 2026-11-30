import { z } from "zod";

/** Every Source the backend can read. Adding one here makes the registry in the API fail to compile until an adapter exists. */
export const sourceIdSchema = z.enum(["danbooru", "gelbooru", "e621", "yandere", "safebooru", "konachan"]);
export type SourceId = z.infer<typeof sourceIdSchema>;

/** One thing a Source can do. The UI disables, never hides, what a Source lacks. */
export const capabilitySchema = z.enum([
  "favorite",
  "vote",
  "comment",
  "comment_read",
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

/** What the API says about a Credential the visitor connected. It never carries the key. */
export const credentialStatusSchema = z.object({
  source: sourceIdSchema,
  /** The user id, login or username the visitor typed; shown as "Connected as ...". */
  user: z.string(),
  /** Where the key lives: `saved` is encrypted in the database for the Account; `session` is in Redis behind the cookie and lapses. */
  storage: z.enum(["saved", "session"]),
  /** When a `session` Credential lapses if nothing uses it (every use pushes it back). Null for a `saved` one, which stays until forgotten. */
  expiresAt: z.iso.datetime().nullable(),
});
export type CredentialStatus = z.infer<typeof credentialStatusSchema>;

/**
 * What `GET /sources` lists for the asking visitor: the adapter's declaration, whether the operator's own key already
 * unlocks it, and the key the visitor connected for it. The Source's site and what the adapter could support later
 * stay on the server.
 */
export const sourceSummarySchema = sourceInfoSchema.omit({ siteUrl: true, supports: true }).extend({
  /** The server has a key for this Source in its environment, so a reader needs none of their own. */
  serverKey: z.boolean(),
  /** This visitor's key for the Source (the session's before the Account's saved one), or null. */
  credential: credentialStatusSchema.nullable(),
});
export type SourceSummary = z.infer<typeof sourceSummarySchema>;

export const sourceListSchema = z.object({
  items: z.array(sourceSummarySchema),
  /** The operator configured a master key, so a logged-in Account may choose "Remember on this account". */
  savingEnabled: z.boolean(),
});
export type SourceList = z.infer<typeof sourceListSchema>;

export const credentialInputSchema = z.object({
  user: z.string().trim().min(1).max(200),
  key: z.string().trim().min(1).max(500),
  /** Keep the key encrypted on the Account instead of for this session. Needs a logged-in Account and a master key. */
  save: z.boolean().default(false),
});
export type CredentialInput = z.infer<typeof credentialInputSchema>;

export const credentialStorageSchema = z.enum(["saved", "session", "all"]);
export type CredentialStorage = z.infer<typeof credentialStorageSchema>;
