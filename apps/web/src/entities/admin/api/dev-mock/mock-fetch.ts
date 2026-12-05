import { serverRequestContext } from "~/shared/api/server-transport";

/**
 * A development switch for the admin states the real API will not produce on demand, chosen by the
 * `unibooru_admin_mock` cookie (set it with `?admin-mock=<scenario>` on any /admin page, `off` to clear it).
 * Every call it does not change reaches the real API.
 *
 * - `loading`: reads never answer in the browser, so the skeletons stay.
 * - `error`: reads fail with a 500.
 * - `empty`: lists come back empty.
 * - `step-up`: the first change answers `step_up_required`, as for a session older than the step-up window.
 * - `conflict`: the first settings change answers 409, as when another admin saved first.
 */
export const MOCK_COOKIE = "unibooru_admin_mock";

const SCENARIOS = ["loading", "error", "empty", "step-up", "conflict"] as const;

type Scenario = (typeof SCENARIOS)[number];

const isScenario = (value: string): value is Scenario => SCENARIOS.some((known) => known === value);

const served = new Set<Scenario>();

function readScenario(): Scenario | undefined {
  const cookie = import.meta.env.SSR ? serverRequestContext()?.cookie : document.cookie;
  const value = cookie
    ?.split(";")
    .map((part) => part.trim().split("="))
    .find(([name]) => name === MOCK_COOKIE)?.[1];

  return value && isScenario(value) ? value : undefined;
}

const answer = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function once(scenario: Scenario): boolean {
  if (served.has(scenario)) {
    return false;
  }

  served.add(scenario);

  return true;
}

export async function mockFetch(
  input: string,
  init: RequestInit | undefined,
  passthrough: (input: string, init?: RequestInit) => Promise<Response>
): Promise<Response> {
  const scenario = readScenario();
  const url = new URL(input, "http://mock.local");
  const method = init?.method ?? "GET";

  if (!scenario || !url.pathname.includes("/admin/")) {
    return passthrough(input, init);
  }

  if (method === "GET") {
    switch (scenario) {
      case "loading":
        if (import.meta.env.SSR) {
          return answer(503, { code: "upstream_unavailable", message: "Loading scenario." });
        }

        return new Promise<Response>(() => {});
      case "error":
        return answer(500, { code: "internal", message: "The database did not answer." });
      case "empty":
        if (url.pathname.endsWith("/users")) {
          return answer(200, { items: [], page: 1, pageSize: 25, total: 0 });
        }

        if (url.pathname.endsWith("/audit")) {
          return answer(200, { items: [], nextCursor: null });
        }

        return passthrough(input, init);
      default:
        return passthrough(input, init);
    }
  }

  if (scenario === "step-up" && once(scenario)) {
    return answer(403, { code: "step_up_required", message: "Sign in again to do this." });
  }

  if (scenario === "conflict" && url.pathname.includes("/admin/settings/") && once(scenario)) {
    return answer(409, { code: "conflict", message: "The setting changed since it was read." });
  }

  return passthrough(input, init);
}

/** `?admin-mock=<scenario>` stores the scenario in the cookie and drops the parameter; `?admin-mock=off` clears it. */
export function mockSwitch(request: Request): Response | null {
  const url = new URL(request.url);
  const chosen = url.searchParams.get("admin-mock");

  if (chosen === null) {
    return null;
  }

  url.searchParams.delete("admin-mock");
  served.clear();
  const cookie = isScenario(chosen)
    ? `${MOCK_COOKIE}=${chosen}; Path=/; SameSite=Lax`
    : `${MOCK_COOKIE}=; Path=/; Max-Age=0`;

  return new Response(null, { status: 302, headers: { Location: `${url.pathname}${url.search}`, "Set-Cookie": cookie } });
}
