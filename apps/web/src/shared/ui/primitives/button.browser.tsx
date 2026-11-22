import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-react";

import { Button } from "./button";

test("renders its label as the accessible name", async () => {
  await render(<Button>Save</Button>);

  await expect.element(page.getByRole("button", { name: "Save" })).toBeVisible();
});

test("calls onClick when clicked", async () => {
  const onClick = vi.fn();
  await render(<Button onClick={onClick}>Save</Button>);

  await page.getByRole("button", { name: "Save" }).click();

  expect(onClick).toHaveBeenCalledTimes(1);
});

test("a disabled button is reported as disabled", async () => {
  await render(<Button disabled>Save</Button>);

  await expect.element(page.getByRole("button", { name: "Save" })).toBeDisabled();
});
