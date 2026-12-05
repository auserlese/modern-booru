import { useSyncExternalStore } from "react";

import { adminReason } from "../api/admin-error";

/** Thrown into the action that asked for a fresh session when the person closes the dialog instead. */
export class StepUpCancelled extends Error {
  constructor() {
    super("Step-up was cancelled.");
    this.name = "StepUpCancelled";
  }
}

type Waiting = { promise: Promise<void>; resolve: () => void; reject: (error: StepUpCancelled) => void };

let waiting: Waiting | null = null;
const unset = () => {};
const listeners = new Set<() => void>();

const notify = () => {
  for (const listener of listeners) {
    listener();
  }
};

function request(): Promise<void> {
  if (waiting) {
    return waiting.promise;
  }

  let resolve: () => void = unset;
  let reject: (error: StepUpCancelled) => void = unset;
  const promise = new Promise<void>((done, fail) => {
    resolve = done;
    reject = fail;
  });

  waiting = { promise, resolve, reject };
  notify();

  return promise;
}

/** Ends the dialog: `true` after the password was accepted, `false` when the person gave up. */
export function settleStepUp(confirmed: boolean): void {
  const current = waiting;
  waiting = null;
  notify();

  if (confirmed) {
    current?.resolve();
  } else {
    current?.reject(new StepUpCancelled());
  }
}

/** True while an action waits for the person to confirm their password. */
export function useStepUpRequested(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);

      return () => listeners.delete(listener);
    },
    () => waiting !== null,
    () => false
  );
}

/** Runs an admin call; when the API wants a fresh session it asks for the password once, then runs it again. */
export async function withStepUp<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error: unknown) {
    if (adminReason(error) !== "step_up_required") {
      throw error;
    }

    await request();

    return run();
  }
}
