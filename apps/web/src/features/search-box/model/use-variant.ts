import { useEffect, useSyncExternalStore } from "react";
import { useSearchParams } from "react-router";

/**
 * Temporary switches the owner can flip from the address bar to try a change before approving it. `?variant=<id>`
 * turns one on and `?variant=off` turns it off again; the choice lasts for the tab, so it survives the navigations
 * a search makes. Everything is off by default, and the server always renders the off state.
 */
const KEY = "unibooru:variant";
const listeners = new Set<() => void>();

function read(): string | null {
  try {
    return globalThis.sessionStorage?.getItem(KEY) ?? null;
  } catch {
    return null;
  }
}

function write(value: string | null) {
  try {
    if (value === null) {
      globalThis.sessionStorage?.removeItem(KEY);
    } else {
      globalThis.sessionStorage?.setItem(KEY, value);
    }
  } catch {
    // Blocked storage: the switch then only lasts for the address that carries it.
  }

  for (const listener of listeners) {
    listener();
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
}

export function useVariant(id: string): boolean {
  const [params] = useSearchParams();
  const asked = params.get("variant");
  const stored = useSyncExternalStore(subscribe, read, () => null);

  useEffect(() => {
    if (asked === "off") {
      write(null);
    } else if (asked !== null && asked !== stored) {
      write(asked);
    }
  }, [asked, stored]);

  return asked === "off" ? false : (asked ?? stored) === id;
}
