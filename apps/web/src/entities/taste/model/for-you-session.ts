import { useCallback, useSyncExternalStore } from "react";

import type { SourceId } from "~/shared/api";

import { FOR_YOU_STALE_TIME } from "../api/taste-queries";

/**
 * What one visit to a Source's For You feed is made of: the seed that picks its pool and the Posts the visitor
 * dismissed from it. It outlives the page so coming back within the feed's stale time shows the cached feed.
 */
export type ForYouSession = { seed: string; dismissed: ReadonlySet<string>; startedAt: number };

const sessions = new Map<SourceId, ForYouSession>();
const listeners = new Set<() => void>();

const newSeed = () => Math.random().toString(36).slice(2, 12);

const start = (): ForYouSession => ({
  seed: newSeed(),
  dismissed: new Set(),
  startedAt: Date.now(),
});

/** The session of a Source, replaced by a new one once the feed it asked for would be stale. */
export function readSession(source: SourceId): ForYouSession {
  const current = sessions.get(source);

  if (current && Date.now() - current.startedAt < FOR_YOU_STALE_TIME) {
    return current;
  }

  const next = start();

  sessions.set(source, next);

  return next;
}

function write(source: SourceId, next: ForYouSession) {
  sessions.set(source, next);

  for (const listener of listeners) {
    listener();
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);

  return () => listeners.delete(listener);
}

export function dismissPost(source: SourceId, id: string) {
  const current = readSession(source);

  write(source, { ...current, dismissed: new Set(current.dismissed).add(id) });
}

export function restartSession(source: SourceId) {
  write(source, start());
}

export function useForYouSession(source: SourceId) {
  const session = useSyncExternalStore(
    subscribe,
    () => readSession(source),
    () => readSession(source)
  );
  const dismiss = useCallback((id: string) => dismissPost(source, id), [source]);
  const restart = useCallback(() => restartSession(source), [source]);

  return { seed: session.seed, dismissed: session.dismissed, dismiss, restart };
}
