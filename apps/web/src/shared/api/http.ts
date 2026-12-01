import wretch from "wretch";
import AbortAddon from "wretch/addons/abort";
import QueryStringAddon from "wretch/addons/queryString";
import { z } from "zod";

import { env } from "../config/env";
import { apiFetch } from "./server-transport";
import { ApiError, NetworkError, ResponseParseError, parseApiErrorBody } from "./errors";

/** The app's only HTTP client. Every call goes through `request`. */
export const http = wretch(env.API_BASE_URL)
  .fetchPolyfill(apiFetch)
  .addon(AbortAddon())
  .addon(QueryStringAddon)
  .accept("application/json");

type Sendable = { res: () => Promise<Response> };

async function send(call: Sendable): Promise<Response> {
  try {
    return await call.res();
  } catch (error: unknown) {
    if (error instanceof wretch.WretchError) {
      throw new ApiError(error.status, error.response.statusText, parseApiErrorBody(error.message));
    }

    if (isAbort(error)) {
      throw error;
    }

    throw new NetworkError(error);
  }
}

/** For calls that answer 204: the same failures as `request`, no body to read. */
export async function requestNoContent(call: Sendable): Promise<void> {
  await send(call);
}

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

/**
 * Sends a wretch call and validates the JSON body with a generated zod schema.
 * Failures surface as `ApiError` (non-2xx), `NetworkError` (no response) or
 * `ResponseParseError` (bad body). Aborts are rethrown untouched so react-query ignores them.
 *
 * ```ts
 * request(zGetHealthResponse, http.get("/health"));
 * ```
 */
export async function request<TSchema extends z.ZodType>(
  schema: TSchema,
  call: Sendable
): Promise<z.output<TSchema>> {
  const response = await send(call);

  let body: unknown;

  try {
    body = await response.json();
  } catch (error: unknown) {
    if (isAbort(error)) {
      throw error;
    }

    throw new ResponseParseError("The response body is not valid JSON.");
  }

  const parsed = schema.safeParse(body);

  if (!parsed.success) {
    throw new ResponseParseError(
      `The response does not match the expected shape: ${z.prettifyError(parsed.error)}`,
      parsed.error.issues
    );
  }

  return parsed.data;
}
