import { z } from "zod";

import { createJsonStore } from "./json-store";

const store = createJsonStore("unibooru:dom-mutation-reload", z.number());

/** When this browser last reloaded itself to recover from a DOM mutation error (see lib/dom-mutation-error). */
export const domMutationReload = {
  read: (): number | null => store.read(),
  write: (at: number) => {
    store.write(at);
  },
};
