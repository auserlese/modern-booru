import { z } from "zod";

import { createJsonStore } from "./json-store";

const store = createJsonStore("unibooru:video-loop", z.boolean());

/** Whether the detail player loops, kept in this browser. On until the person turns it off. */
export const videoLoop = {
  read: (): boolean => store.read() ?? true,
  subscribe: store.subscribe,
  write: (loop: boolean) => {
    store.write(loop);
  },
};
