import { afterEach, describe, expect, it, vi } from "vitest";

import { PostHogService } from "./posthog.service";

type Sent = { distinctId?: string; properties?: Record<string, unknown> };

const captured = vi.fn<(error: Error, options?: Sent) => void>();
const shutdown = vi.fn(() => Promise.resolve());

vi.mock("posthog-node", () => ({
  PostHog: class {
    captureException = captured;
    flush = () => Promise.resolve();
    shutdown = shutdown;
  },
}));

const env = (token?: string) => ({ POSTHOG_PROJECT_TOKEN: token, POSTHOG_HOST: "https://eu.i.posthog.com" });

afterEach(() => {
  captured.mockClear();
  shutdown.mockClear();
});

describe("PostHogService", () => {
  it("does nothing without a token", async () => {
    const service = new PostHogService(env());

    service.captureFailure(new Error("boom"));
    await service.captureFatal(new Error("boom"));
    await service.onApplicationShutdown();

    expect(service.enabled).toBe(false);
    expect(captured).not.toHaveBeenCalled();
    expect(shutdown).not.toHaveBeenCalled();
  });

  it("reports a failure under the browser id, masking secrets in the message and stack", () => {
    const service = new PostHogService(env("phc_test"));
    const error = new Error("connect ECONNREFUSED postgres://unibooru:hunter2@10.0.0.5:5432/unibooru");

    service.captureFailure(error, { browserId: "browser_1", sessionId: "s1", properties: { requestId: "r1" } });

    const [sent, options] = captured.mock.calls[0] ?? [];

    expect(sent?.message).not.toContain("hunter2");
    expect(sent?.stack).not.toContain("hunter2");
    expect(options?.distinctId).toBe("browser_1");
    expect(options?.properties).toMatchObject({ $session_id: "s1", requestId: "r1" });
  });

  it("never creates a person, whatever properties the caller passes", () => {
    new PostHogService(env("phc_test")).captureFailure(new Error("x"), {
      browserId: "browser_1",
      properties: { $process_person_profile: true },
    });

    expect(captured.mock.calls[0]?.[1]?.properties).toMatchObject({ $process_person_profile: false });
  });

  it("sends no id of its own when the browser sent none", () => {
    new PostHogService(env("phc_test")).captureFailure(new Error("x"));

    expect(captured.mock.calls[0]?.[1]?.distinctId).toBeUndefined();
  });

  it("flushes the queue when the app closes", async () => {
    await new PostHogService(env("phc_test")).onApplicationShutdown();

    expect(shutdown).toHaveBeenCalledOnce();
  });
});
