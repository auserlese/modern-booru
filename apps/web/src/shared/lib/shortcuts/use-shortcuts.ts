import { useEffect, useRef } from "react";

import { isTypingTarget, shortcutFor, shortcuts, type ShortcutId } from "./registry";

export type ShortcutHandlers = Partial<Record<ShortcutId, (event: KeyboardEvent) => void>>;

/**
 * Runs a handler when its shortcut is pressed. Plain keys are ignored while a text field has focus; one with
 * Ctrl or Cmd still works there. It listens in the capture phase because a dialog's focus manager swallows arrow keys
 * before they bubble to the window.
 */
export function useShortcuts(handlers: ShortcutHandlers, enabled = true): void {
  const latest = useRef(handlers);

  useEffect(() => {
    latest.current = handlers;
  });

  useEffect(() => {
    if (!enabled) {
      return undefined;
    }

    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented) {
        return;
      }

      const ids = shortcuts.map((shortcut) => shortcut.id).filter((candidate) => latest.current[candidate]);
      const id = shortcutFor(event, ids);

      if (id === null || (isTypingTarget(event.target) && !(event.ctrlKey || event.metaKey))) {
        return;
      }

      latest.current[id]?.(event);
    };

    window.addEventListener("keydown", onKey, true);

    return () => {
      window.removeEventListener("keydown", onKey, true);
    };
  }, [enabled]);
}
