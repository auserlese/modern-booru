import { z } from "zod";

import { permissionsSchema } from "./authz/ability";

export const themeSchema = z.enum(["dark", "dim", "mocha", "light"]);
export type Theme = z.infer<typeof themeSchema>;
export const themes = themeSchema.options;

/** What the grid does with a Post whose tags match the Blacklist. */
export const blacklistModeSchema = z.enum(["blur", "hide", "show"]);
export type BlacklistMode = z.infer<typeof blacklistModeSchema>;

export const DENSITY_MIN = 1;
export const DENSITY_MAX = 10;

/**
 * Display settings, global per Account (kept in the browser for anonymous users). Every field has a default,
 * so a stored object from an older version, or `{}`, always parses to a complete Preferences.
 */
export const preferencesSchema = z.object({
  theme: themeSchema.default("dark"),
  /** 1 (large thumbs) to 10 (many small ones). */
  density: z.number().int().min(DENSITY_MIN).max(DENSITY_MAX).default(4),
  /** Backend-enforced; only an Account that confirmed adulthood can turn it off. */
  safeMode: z.boolean().default(true),
  blacklistMode: blacklistModeSchema.default("blur"),
  translationNotes: z.boolean().default(true),
  visitedMarks: z.boolean().default(true),
  hoverPeek: z.boolean().default(true),
  /** A gif tile moves while the pointer is over it. Off by default; a stored object without it parses to off. */
  animateGifsOnHover: z.boolean().default(false),
  /** The detail view starts a video as soon as it opens. On by default, and a stored object without it parses to on. */
  autoplayVideos: z.boolean().default(true),
});
export type Preferences = z.infer<typeof preferencesSchema>;

export const defaultPreferences: Preferences = preferencesSchema.parse({});

/** The account the session belongs to; never carries the password or tokens. */
export const accountSchema = z.object({
  id: z.string(),
  username: z.string(),
  email: z.string(),
});
export type Account = z.infer<typeof accountSchema>;

/** Body of the explicit 18+ confirmation that turns Safe mode off. */
export const confirmAdultSchema = z.object({ confirmAdult: z.literal(true) });

/** `initialized` is false until the Account has saved Preferences once; the web app imports its local ones then. */
export const preferencesStateSchema = z.object({
  preferences: preferencesSchema,
  initialized: z.boolean(),
  /** The instance locks Safe mode on and this Account may not see past it, so the setting cannot be turned off. */
  safeModeLocked: z.boolean(),
});
export type PreferencesState = z.infer<typeof preferencesStateSchema>;

/**
 * Who the session belongs to and what is kept for them, in one answer: the Account and its Preferences, both null
 * for a visitor, and what the viewer may do (no rules for a visitor).
 */
export const meSchema = z.object({
  account: accountSchema.nullable(),
  preferences: preferencesStateSchema.nullable(),
  permissions: permissionsSchema,
  /** The server keeps Safe mode on for this viewer: always set for a visitor when the instance locks it, so the UI can say so before login. */
  safeModeLocked: z.boolean(),
});
export type Me = z.infer<typeof meSchema>;
