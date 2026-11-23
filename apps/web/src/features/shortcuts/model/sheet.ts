import { useSyncExternalStore } from "react";

let open = false;
const listeners = new Set<() => void>();

const set = (next: boolean) => {
  open = next;

  for (const listener of listeners) {
    listener();
  }
};

/** Whether the shortcuts sheet is showing. One sheet for the whole app, opened from the key or from a button. */
export const shortcutsSheet = {
  open: () => {
    set(true);
  },
  close: () => {
    set(false);
  },
  toggle: () => {
    set(!open);
  },
  subscribe: (listener: () => void) => {
    listeners.add(listener);

    return () => {
      listeners.delete(listener);
    };
  },
  read: () => open,
};

export function useShortcutsSheetOpen(): boolean {
  return useSyncExternalStore(shortcutsSheet.subscribe, shortcutsSheet.read, () => false);
}
