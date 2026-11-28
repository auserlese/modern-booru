import { AuthError } from "~/entities/account";
import { NetworkError } from "~/shared/api";
import { m } from "~/shared/i18n";

/** The sentence for a failed auth call. Better Auth's codes each get their own; anything else is generic. */
export function describeAuthError(error: unknown): string {
  if (error instanceof NetworkError) {
    return m.error_network();
  }

  if (error instanceof AuthError) {
    if (error.status === 429) {
      return m.auth_error_rate_limited();
    }

    switch (error.code) {
      case "INVALID_EMAIL_OR_PASSWORD":
      case "INVALID_USERNAME_OR_PASSWORD":
        return m.auth_error_bad_credentials();
      case "EMAIL_NOT_VERIFIED":
        return m.auth_error_unverified();
      case "USER_ALREADY_EXISTS":
      case "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL":
        return m.auth_error_email_taken();
      case "USERNAME_IS_ALREADY_TAKEN":
      case "USERNAME_IS_ALREADY_TAKEN_PLEASE_TRY_ANOTHER":
        return m.auth_error_username_taken();
      case "INVALID_USERNAME":
      case "USERNAME_IS_INVALID":
        return m.auth_error_username_invalid();
      case "PASSWORD_TOO_SHORT":
        return m.auth_error_password_short();
      case "INVALID_TOKEN":
        return m.auth_error_invalid_token();
      case "ADULT_CONFIRMATION_REQUIRED":
        return m.auth_error_adult();
      default:
        break;
    }
  }

  return m.auth_error_generic();
}

export const isUnverified = (error: unknown) =>
  error instanceof AuthError && error.code === "EMAIL_NOT_VERIFIED";
