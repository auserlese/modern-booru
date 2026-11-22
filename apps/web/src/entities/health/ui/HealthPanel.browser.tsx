import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-react";

import { HealthPanel } from "./HealthPanel";

function renderPanel() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

  return render(
    <QueryClientProvider client={client}>
      <HealthPanel />
    </QueryClientProvider>
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

test("shows which service is down when the API reports degraded", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(() =>
      Promise.resolve(
        Response.json({
          status: "degraded",
          services: { postgres: "up", redis: "down" },
          time: new Date().toISOString(),
        })
      )
    )
  );

  await renderPanel();

  await expect.element(page.getByText("Overall: degraded")).toBeVisible();
  await expect.element(page.getByText("Redis: down")).toBeVisible();
  await expect.element(page.getByText("Postgres: up")).toBeVisible();
});

test("offers a retry when the API does not answer", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.reject(new TypeError("fetch failed")))
  );

  await renderPanel();

  await expect.element(page.getByRole("alert")).toHaveTextContent("The API did not answer.");
  await expect.element(page.getByRole("button", { name: "Retry" })).toBeVisible();
});
