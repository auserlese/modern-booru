import { z } from "zod";

import { createJsonStore } from "./json-store";

const soundSchema = z.object({ volume: z.number().min(0).max(1), muted: z.boolean() });

export type VideoSound = z.infer<typeof soundSchema>;

const store = createJsonStore("nocturne:video-sound", soundSchema);
const FULL: VideoSound = { volume: 1, muted: false };

/** The player's volume and mute, kept in this browser so the next video sounds the same. */
export const videoSound = {
  read: (): VideoSound => store.read() ?? FULL,
  subscribe: store.subscribe,
  write: (sound: VideoSound) => {
    store.write(sound);
  },
};
