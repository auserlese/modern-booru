import { z } from "zod";

/** Every Source the backend can read. Adding one here makes the registry in the API fail to compile until an adapter exists. */
export const sourceIdSchema = z.enum(["danbooru", "gelbooru", "e621", "yandere", "safebooru", "konachan"]);
export type SourceId = z.infer<typeof sourceIdSchema>;

/** How the browser asks a Source's CDN for media, as measured in a real browser. */
export type SourceMedia = {
  /** Hosts the Source serves media from, as `host` or `*.suffix`. */
  hosts: readonly string[];
  /**
   * The `referrerpolicy` of an `<img>` loaded from those hosts. `no-referrer` unless the CDN refuses a request that has
   * none (Cloudflare in front of Danbooru and e621 answers a cross-site request without a Referer with 403); then `origin`,
   * which sends the site's origin and nothing more. A `<video>` has no such attribute and follows the page's policy.
   */
  referrerPolicy: "no-referrer" | "origin";
  /**
   * The browser cannot load this CDN's files itself, so the API relays them under `/media/relay` (Gelbooru's hotlink
   * guard redirects every request whose Referer is not gelbooru.com, and a page cannot send another site's Referer).
   */
  relay: boolean;
};

/**
 * Where each Source's media lives and how a browser must ask for it. The one table the API reads to decide what it
 * may fetch and what it relays, and the web reads to build the Content-Security-Policy and every media element's
 * referrer policy. A new Source cannot ship without saying where its media lives.
 */
export const sourceMedia: Record<SourceId, SourceMedia> = {
  danbooru: { hosts: ["*.donmai.us"], referrerPolicy: "origin", relay: false },
  // static1.e621.net is the one CDN host e621's file docs name.
  e621: { hosts: ["e621.net", "*.e621.net"], referrerPolicy: "origin", relay: false },
  // Files come from files.yande.re and previews from assets.yande.re; files.yande.re redirects a foreign Referer to the post page.
  yandere: { hosts: ["yande.re", "*.yande.re"], referrerPolicy: "no-referrer", relay: false },
  // Safebooru serves files from safebooru.org/images, /samples and /thumbnails.
  safebooru: { hosts: ["safebooru.org", "*.safebooru.org"], referrerPolicy: "no-referrer", relay: false },
  // konachan.net serves its images from the site itself (konachan.net/image, /sample); konachan.com is the explicit twin.
  konachan: {
    hosts: ["konachan.net", "*.konachan.net", "konachan.com", "*.konachan.com"],
    referrerPolicy: "no-referrer",
    relay: false,
  },
  // img3.gelbooru.com serves files and samples; video-cdn3.gelbooru.com and the other numbered hosts follow the pattern.
  gelbooru: { hosts: ["gelbooru.com", "*.gelbooru.com"], referrerPolicy: "no-referrer", relay: true },
};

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
