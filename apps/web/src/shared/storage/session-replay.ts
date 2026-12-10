import { z } from "zod";

import { createJsonStore } from "./json-store";

export const SESSION_REPLAY_KEY = "unibooru:session-replay";

const store = createJsonStore(SESSION_REPLAY_KEY, z.boolean());

/** Whether this browser may be recorded in session replays. On until the person turns it off. */
export const sessionReplay = {
  read: (): boolean => store.read() ?? true,
  subscribe: store.subscribe,
  write: (allowed: boolean) => {
    store.write(allowed);
  },
};
