import { delay } from "es-toolkit";

/** Injected so rate limiting is testable without real waiting. */
export type Clock = {
  now(): number;
  sleep(ms: number): Promise<void>;
};

export const systemClock: Clock = {
  now: () => Date.now(),
  sleep: delay,
};

export const CLOCK = Symbol("CLOCK");
