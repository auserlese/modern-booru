import { z } from "zod";

import { m } from "~/shared/i18n";

import { MIN_PASSWORD_LENGTH } from "./password-strength";

const required = { error: () => m.auth_error_required() };

export const identifierField = z.string().trim().min(1, required);

export const usernameField = z
  .string()
  .regex(/^[a-z0-9_.]{3,24}$/i, { error: () => m.auth_error_username_invalid() });

export const emailField = z
  .string()
  .trim()
  .pipe(z.email({ error: () => m.auth_error_email_invalid() }));

export const passwordField = z
  .string()
  .min(MIN_PASSWORD_LENGTH, { error: () => m.auth_error_password_short() });

/** A new password typed twice, the second time against the first. */
export const newPasswordSchema = z
  .object({ password: passwordField, confirm: z.string() })
  .refine((value) => value.confirm === value.password, {
    path: ["confirm"],
    error: () => m.auth_error_password_mismatch(),
  });
