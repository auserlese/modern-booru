import { z } from "zod";

import { m } from "~/shared/i18n";

export const EXPIRIES = ["never", "day", "week", "month"] as const;

export type Expiry = (typeof EXPIRIES)[number];

export const zExpiry = z.enum(EXPIRIES);

const DAYS: Record<Exclude<Expiry, "never">, number> = { day: 1, week: 7, month: 30 };

export const expiryLabels = (): Record<Expiry, string> => ({
  never: m.admin_expiry_never(),
  day: m.admin_expiry_day(),
  week: m.admin_expiry_week(),
  month: m.admin_expiry_month(),
});

/** The moment a time-boxed role or grant lapses, counted from now; null when it never does. */
export const expiresAtOf = (expiry: Expiry, now = Date.now()): string | null =>
  expiry === "never" ? null : new Date(now + DAYS[expiry] * 86_400_000).toISOString();
