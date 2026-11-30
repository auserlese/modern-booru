import type { AccountEvent } from "@unibooru/schemas";

export type AccountEventListener = (event: AccountEvent) => void;

/**
 * Tells an Account's open pages that something changed. The process that changes it (the API, or a worker apart
 * from it) publishes; the processes that hold the pages' streams deliver. Publishing never fails the caller: a
 * page that misses an event reads its state again when its stream reconnects.
 */
export type AccountEvents = {
  publish(accountId: string, event: AccountEvent): void;
  /** Returns the function that stops listening. */
  subscribe(accountId: string, listener: AccountEventListener): () => void;
};

/** In one process only: for tests, where nothing runs apart from the API. */
export class MemoryAccountEvents implements AccountEvents {
  private readonly listeners = new Map<string, Set<AccountEventListener>>();
  readonly published: { accountId: string; event: AccountEvent }[] = [];

  publish(accountId: string, event: AccountEvent) {
    this.published.push({ accountId, event });

    for (const listener of this.listeners.get(accountId) ?? []) {
      listener(event);
    }
  }

  subscribe(accountId: string, listener: AccountEventListener) {
    const set = this.listeners.get(accountId) ?? new Set<AccountEventListener>();

    set.add(listener);
    this.listeners.set(accountId, set);

    return () => {
      set.delete(listener);
    };
  }
}
