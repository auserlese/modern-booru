import wretch from "wretch";

import { http } from "~/shared/api";

/**
 * A refusal from Better Auth. `code` is its own upper-case code (`INVALID_EMAIL_OR_PASSWORD`,
 * `EMAIL_NOT_VERIFIED`...), which the auth forms map to a sentence; `status` tells rate limits (429) apart.
 */
export class AuthError extends Error {
  readonly status: number;
  readonly code: string | undefined;

  constructor(status: number, code: string | undefined, message: string) {
    super(message);
    this.name = "AuthError";
    this.status = status;
    this.code = code;
  }
}

function codeOf(text: string): { code?: string; message?: string } {
  try {
    const body: unknown = JSON.parse(text);

    if (typeof body === "object" && body !== null) {
      const code = "code" in body && typeof body.code === "string" ? body.code : undefined;
      const message =
        "message" in body && typeof body.message === "string" ? body.message : undefined;

      return { ...(code ? { code } : {}), ...(message ? { message } : {}) };
    }
  } catch {
    // Not JSON: a proxy error page, for instance.
  }

  return {};
}

async function post(path: string, body: object): Promise<void> {
  try {
    await http.url(path).json(body).post().res();
  } catch (error: unknown) {
    if (error instanceof wretch.WretchError) {
      const { code, message } = codeOf(error.message);

      throw new AuthError(error.status, code, message ?? `Auth responded ${error.status}`);
    }

    throw error;
  }
}

/** The origin the emailed links come back to. Better Auth only redirects to trusted origins. */
const here = (path: string) => `${window.location.origin}${path}`;

export type SignUpInput = { username: string; email: string; password: string };

/** Better Auth's own endpoints (`/auth/*`); they are not in the OpenAPI document. */
export const authApi = {
  signUp: ({ username, email, password }: SignUpInput) =>
    post("/auth/sign-up/email", {
      name: username,
      username,
      email,
      password,
      adultConfirmed: true,
      callbackURL: here("/auth/verified"),
    }),

  /**
   * An `@` means an email; usernames cannot contain one. The callback is where a re-sent verification link lands.
   * Without `rememberMe` Better Auth sets a session cookie that ends with the browser; with it, one that lasts.
   */
  logIn: (identifier: string, password: string, rememberMe: boolean) =>
    identifier.includes("@")
      ? post("/auth/sign-in/email", {
          email: identifier,
          password,
          rememberMe,
          callbackURL: here("/auth/verified"),
        })
      : post("/auth/sign-in/username", {
          username: identifier,
          password,
          rememberMe,
          callbackURL: here("/auth/verified"),
        }),

  logOut: () => post("/auth/sign-out", {}),

  resendVerification: (email: string) =>
    post("/auth/send-verification-email", { email, callbackURL: here("/auth/verified") }),

  requestReset: (email: string) =>
    post("/auth/request-password-reset", { email, redirectTo: here("/auth/reset") }),

  resetPassword: (token: string, newPassword: string) =>
    post("/auth/reset-password", { token, newPassword }),
};
