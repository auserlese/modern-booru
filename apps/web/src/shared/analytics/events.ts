import type { SourceId } from "~/shared/api";

/** Where a Post was acted on, so one event name serves every place the same action lives. */
export type PostSurface = "detail" | "grid" | "for_you";

/**
 * The verbs an event may end in, present tense, as PostHog's best practices ask. Add one here on purpose, never
 * ad hoc: a drifting vocabulary is what makes events unqueryable later.
 */
type Verb =
  | "click"
  | "submit"
  | "create"
  | "view"
  | "add"
  | "update"
  | "delete"
  | "remove"
  | "start"
  | "end"
  | "cancel"
  | "connect"
  | "disconnect"
  | "copy"
  | "switch";

/** `category:object_action`, lower snake case. `NamesAreValid` fails to compile when a name breaks it. */
type EventName = `${string}:${string}_${Verb}`;

/**
 * Every event the app sends, with the properties each carries. Names are fixed strings; what varies goes in a
 * property (`source_id`), never in the name. Booleans start with `is_` or `has_`. No property holds free text,
 * emails or a search's literal terms.
 */
export type AnalyticsEvents = {
  "auth:account_create": { signup_method: "email" };
  "auth:session_start": { login_method: "email" | "username"; is_remembered: boolean };
  "auth:session_end": undefined;
  "auth:password_reset_request_submit": undefined;
  "auth:password_reset_submit": undefined;

  "search:query_submit": { source_id: SourceId; term_count: number; search_mode: "raw" | "tag" };
  "search:saved_search_create": undefined;
  "search:saved_search_delete": undefined;
  "follow:follow_create": { target_kind: string };
  "follow:follow_delete": { target_kind: string };

  "post:post_view": { source_id: SourceId };
  "post:favorite_add": { source_id: SourceId | null; is_guest: boolean };
  "post:favorite_remove": { source_id: SourceId | null; is_guest: boolean };
  "post:vote_update": {
    source_id: SourceId | null;
    vote_value: -1 | 0 | 1;
    has_reason: boolean;
    surface: PostSurface;
  };
  "post:comment_create": { source_id: SourceId };
  "post:download_click": { source_id: SourceId };
  "post:link_copy": { source_id: SourceId };

  "collection:collection_create": undefined;
  "collection:item_add": { source_id: SourceId | null };
  "collection:item_remove": { source_id: SourceId | null };
  "collection:batch_submit": { action: "remove" | "copy" | "move"; item_count: number };
  "collection:sort_update": { sort: "recent" | "name" | "size" | "newest" | "oldest" };
  "collection:local_import_submit": { item_count: number };

  "blacklist:tag_add": { is_global: boolean };
  "blacklist:tag_remove": { is_global: boolean };

  "source:source_switch": { source_id: SourceId };
  "source:credential_connect": { source_id: SourceId };
  "source:credential_disconnect": { source_id: SourceId };
  "history:import_start": { source_id: SourceId };
  "history:import_cancel": { source_id: SourceId };

  "settings:theme_update": { theme: string };
  "settings:safe_mode_update": { is_enabled: boolean };
};

export type AnalyticsEventName = keyof AnalyticsEvents;

/** Compile-time check: resolves to `never` and breaks the build when an event name is not `category:object_action`. */
export type NamesAreValid = [Exclude<AnalyticsEventName, EventName>] extends [never] ? true : never;
export const namesAreValid: NamesAreValid = true;
