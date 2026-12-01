import type { z } from "zod";

/** The part of `Storage` the stores use, so tests can pass a plain object. */
export type StorageArea = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export type JsonStore<T> = {
  /** The stored value, or null when nothing valid is stored (missing, unparsable, or not matching the schema). */
  read: () => T | null;
  write: (value: T) => void;
  remove: () => void;
  /** For `useSyncExternalStore`: fires on writes in this tab and in other tabs. */
  subscribe: (listener: () => void) => () => void;
};

function defaultArea(): StorageArea | null {
  // On the server `localStorage` is Node's own experimental one, which is not the visitor's.
  if (typeof window === "undefined") {
    return null;
  }

  try {
    return globalThis.localStorage;
  } catch {
    // Blocked storage (private modes, disabled cookies) throws on access.
    return null;
  }
}

/** The app was called Nocturne before Unibooru; its stored values move to the new key prefix once. */
function migrateLegacyKeys() {
  if (typeof window === "undefined") {
    return;
  }

  try {
    const storage = globalThis.localStorage;
    const legacy: string[] = [];

    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);

      if (key?.startsWith("nocturne:")) {
        legacy.push(key);
      }
    }

    for (const oldKey of legacy) {
      const newKey = `unibooru:${oldKey.slice("nocturne:".length)}`;
      const value = storage.getItem(oldKey);

      if (value !== null && storage.getItem(newKey) === null) {
        storage.setItem(newKey, value);
      }

      storage.removeItem(oldKey);
    }
  } catch {
    // Blocked or missing storage: nothing to carry over.
  }
}

migrateLegacyKeys();

/**
 * The one way the app touches browser storage: one key, one zod schema. Reads validate, so a value written
 * by an older version or edited by hand never reaches the UI in a shape the types do not describe.
 * `read` returns the same object while the stored text is unchanged, which `useSyncExternalStore` needs.
 */
export function createJsonStore<S extends z.ZodType>(
  key: string,
  schema: S,
  area: StorageArea | null = defaultArea()
): JsonStore<z.output<S>> {
  const listeners = new Set<() => void>();
  let cachedText: string | null | undefined;
  let cachedValue: z.output<S> | null = null;

  const notify = () => {
    for (const listener of listeners) {
      listener();
    }
  };

  const read = () => {
    let text: string | null = null;

    try {
      text = area?.getItem(key) ?? null;
    } catch {
      text = null;
    }

    if (text === cachedText) {
      return cachedValue;
    }

    cachedText = text;
    cachedValue = null;

    if (text !== null) {
      try {
        const parsed = schema.safeParse(JSON.parse(text));

        cachedValue = parsed.success ? parsed.data : null;
      } catch {
        cachedValue = null;
      }
    }

    return cachedValue;
  };

  return {
    read,
    write: (value) => {
      try {
        area?.setItem(key, JSON.stringify(value));
      } catch {
        // Quota or blocked storage: the value simply is not remembered.
      }

      notify();
    },
    remove: () => {
      try {
        area?.removeItem(key);
      } catch {
        // Nothing stored, nothing to remove.
      }

      notify();
    },
    subscribe: (listener) => {
      listeners.add(listener);

      const onStorage = (event: StorageEvent) => {
        if (event.key === key || event.key === null) {
          listener();
        }
      };

      globalThis.addEventListener?.("storage", onStorage);

      return () => {
        listeners.delete(listener);
        globalThis.removeEventListener?.("storage", onStorage);
      };
    },
  };
}
