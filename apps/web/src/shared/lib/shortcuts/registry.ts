import { m } from "~/shared/i18n";

/** One key, optionally with Ctrl (Cmd on a Mac). Letters are matched without regard to case. */
export type Combo = { key: string; mod?: boolean };

export type ShortcutScope = "global" | "grid" | "detail";

export type ShortcutId =
  | "search"
  | "help"
  | "rail"
  | "open"
  | "cursorNext"
  | "cursorPrevious"
  | "cursorDown"
  | "cursorUp"
  | "cursorFavorite"
  | "cursorCollect"
  | "cursorClear"
  | "next"
  | "previous"
  | "notes"
  | "favorite"
  | "close";

export type Shortcut = {
  id: ShortcutId;
  scope: ShortcutScope;
  combos: readonly Combo[];
  /** How the keys read in the sheet, one entry per combo. */
  display: readonly string[];
  description: () => string;
};

/** Every shortcut the app handles. The sheet lists this table and the handlers look their keys up in it. */
export const shortcuts: readonly Shortcut[] = [
  {
    id: "search",
    scope: "global",
    combos: [{ key: "/" }],
    display: ["/"],
    description: m.shortcut_search,
  },
  {
    id: "help",
    scope: "global",
    combos: [{ key: "?" }],
    display: ["?"],
    description: m.shortcut_help,
  },
  {
    id: "rail",
    scope: "global",
    combos: [{ key: "\\", mod: true }],
    display: ["Ctrl \\"],
    description: m.shortcut_rail,
  },
  {
    id: "cursorNext",
    scope: "grid",
    combos: [{ key: "j" }, { key: "ArrowRight" }],
    display: ["J", "→"],
    description: m.shortcut_cursor_next,
  },
  {
    id: "cursorPrevious",
    scope: "grid",
    combos: [{ key: "k" }, { key: "ArrowLeft" }],
    display: ["K", "←"],
    description: m.shortcut_cursor_previous,
  },
  {
    id: "cursorDown",
    scope: "grid",
    combos: [{ key: "ArrowDown" }],
    display: ["↓"],
    description: m.shortcut_cursor_down,
  },
  {
    id: "cursorUp",
    scope: "grid",
    combos: [{ key: "ArrowUp" }],
    display: ["↑"],
    description: m.shortcut_cursor_up,
  },
  {
    id: "open",
    scope: "grid",
    combos: [{ key: "Enter" }, { key: "o" }],
    display: ["Enter", "O"],
    description: m.shortcut_open,
  },
  {
    id: "cursorFavorite",
    scope: "grid",
    combos: [{ key: "f" }],
    display: ["F"],
    description: m.shortcut_cursor_favorite,
  },
  {
    id: "cursorCollect",
    scope: "grid",
    combos: [{ key: "c" }],
    display: ["C"],
    description: m.shortcut_cursor_collect,
  },
  {
    id: "cursorClear",
    scope: "grid",
    combos: [{ key: "Escape" }],
    display: ["Esc"],
    description: m.shortcut_cursor_clear,
  },
  {
    id: "next",
    scope: "detail",
    combos: [{ key: "ArrowRight" }],
    display: ["→"],
    description: m.shortcut_next,
  },
  {
    id: "previous",
    scope: "detail",
    combos: [{ key: "ArrowLeft" }],
    display: ["←"],
    description: m.shortcut_previous,
  },
  {
    id: "notes",
    scope: "detail",
    combos: [{ key: "n" }],
    display: ["N"],
    description: m.shortcut_notes,
  },
  {
    id: "favorite",
    scope: "detail",
    combos: [{ key: "f" }],
    display: ["F"],
    description: m.shortcut_favorite,
  },
  {
    id: "close",
    scope: "detail",
    combos: [{ key: "Escape" }],
    display: ["Esc"],
    description: m.shortcut_close,
  },
];

type KeyInfo = Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey">;

export function matches(event: KeyInfo, combo: Combo): boolean {
  const mod = event.ctrlKey || event.metaKey;

  return (
    !event.altKey &&
    mod === (combo.mod ?? false) &&
    (event.key === combo.key || event.key.toLowerCase() === combo.key.toLowerCase())
  );
}

/** The shortcut a key press triggers among the ones asked for, if any. */
export function shortcutFor(event: KeyInfo, ids: readonly ShortcutId[]): ShortcutId | null {
  return (
    shortcuts.find(
      (shortcut) =>
        ids.includes(shortcut.id) && shortcut.combos.some((combo) => matches(event, combo))
    )?.id ?? null
  );
}

/** A text field, or a media player whose controls own the arrow keys: its keys are not shortcuts. */
export function isTypingTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      ["INPUT", "TEXTAREA", "SELECT", "VIDEO", "AUDIO"].includes(target.tagName))
  );
}
