import type { SourceId } from "~/shared/api";

/**
 * Sources this tab connected and has not removed on purpose. If the API later says one needs a key again,
 * the session ran out, and the empty state can say so. It holds ids only, never a key, and a reload forgets it.
 */
const connected = new Set<SourceId>();

export const rememberConnected = (source: SourceId) => connected.add(source);
export const forgetConnected = (source: SourceId) => connected.delete(source);
export const wasConnectedHere = (source: SourceId) => connected.has(source);
