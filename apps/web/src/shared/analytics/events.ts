import type { SourceId } from "~/shared/api";

/** Where an error was shown, so one event serves every list and page. */
export type ErrorSurface =
  | "grid"
  | "detail"
  | "related"
  | "pools"
  | "collections"
  | "following"
  | "for_you"
  | "other";

/** How a Search was started, so the same event serves the box, the tag lists and the empty-result suggestions. */
export type SearchInputMethod =
  | "typed"
  | "autocomplete"
  | "tag_rail"
  | "facet"
  | "empty_suggestion";

/** The Query behind a search event: its terms as written (tags are public content), how many, and whether it names a rating. */
export type QueryProperties = {
  query_terms: string;
  term_count: number;
  has_rating_term: boolean;
};

/** How a post page was reached: straight from outside, from the grid, or stepping to a neighbour. */
export type PostEntry = "landing" | "grid" | "next_prev";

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
  | "switch"
  | "fail"
  | "block"
  | "load"
  | "close"
  | "navigate";

/** `category:object_action`, lower snake case. `NamesAreValid` fails to compile when a name breaks it. */
type EventName = `${string}:${string}_${Verb}`;

/**
 * Every event the app sends, with the properties each carries. Names are fixed strings; what varies goes in a
 * property (`source_id`), never in the name. Booleans start with `is_` or `has_`. No property holds free text
 * or emails. A search's terms are the exception: they are public tags, not personal data.
 */
export type AnalyticsEvents = {
  "auth:account_create": { signup_method: "email" };
  "auth:session_start": { login_method: "email" | "username"; is_remembered: boolean };
  "auth:session_end": undefined;
  "auth:password_reset_request_submit": undefined;
  "auth:password_reset_submit": undefined;

  "auth:account_create_start": { entry: string };
  "auth:account_create_fail": { reason: string };
  "auth:session_start_fail": { reason: string };

  "error:error_state_view": {
    reason: string;
    http_status: number | null;
    source_id: SourceId | null;
    surface: ErrorSurface;
    is_next_page: boolean;
  };
  "error:retry_click": {
    reason: string;
    source_id: SourceId | null;
    surface: ErrorSurface;
    is_next_page: boolean;
  };

  "search:query_submit": QueryProperties & {
    source_id: SourceId;
    search_mode: "raw" | "tag";
    input_method: SearchInputMethod;
  };
  "search:empty_results_view": QueryProperties & {
    source_id: SourceId;
    has_metatag: boolean;
    search_mode: "raw" | "tag";
  };
  "search:term_remove": {
    source_id: SourceId;
    term_kind: "tag" | "rating" | "score" | "meta" | "invalid";
    remaining_count: number;
    via: "chip" | "backspace" | "clear" | "empty_suggestion" | "facet";
  };
  "search:filter_update": {
    source_id: SourceId;
    filter: "rating" | "score" | "reset";
    value: string;
  };
  "search:tag_click": {
    source_id: SourceId;
    from: "tag_rail" | "facet";
    tag_category: string | null;
    action: "add" | "exclude" | "only" | "remove" | "open";
  };
  "search:tag_limit_block": { source_id: SourceId | null; surface: ErrorSurface };
  "safety:rating_filter_block": {
    source_id: SourceId;
    requested_rating: string;
    via: "search_term" | "filter_menu" | "url";
    is_account: boolean;
    safe_mode_locked: boolean;
  };
  "safety:safe_mode_lock_view": {
    is_account: boolean;
    safe_mode_locked: boolean;
    surface: "settings" | "settings_popover" | "filters_menu" | "empty_results";
  };
  "search:saved_search_create": undefined;
  "search:saved_search_delete": undefined;
  "follow:follow_create": { target_kind: string };
  "follow:follow_delete": { target_kind: string };

  "post:post_view": { source_id: SourceId; entry: PostEntry };
  "post:post_close": { source_id: SourceId; dwell_ms: number };
  "post:post_navigate": {
    source_id: SourceId;
    direction: "next" | "previous";
    method: "button" | "key" | "swipe";
  };
  "post:action_block": {
    source_id: SourceId;
    action: "vote" | "favorite" | "blacklist";
    reason: string;
  };
  "post:media_load_fail": {
    source_id: SourceId | null;
    media_kind: "image" | "video" | "thumb";
    surface: "tile" | "detail";
    media_host: string | null;
  };
  "feed:page_load": {
    source_id: SourceId;
    page_index: number;
    items_loaded: number;
    surface: "grid";
  };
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

  "source:source_switch": { source_id: SourceId; from_source_id: SourceId; via: "switcher" };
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
