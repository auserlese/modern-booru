import { useEffect } from "react";
import { useLocation, useParams } from "react-router";

import { ApiError, NetworkError, type SourceId } from "~/shared/api";
import { isSourceId } from "~/shared/lib/routes";

import type { ErrorSurface } from "./events";
import { useCapture } from "./use-capture";

/** A short stable code for a failed request: the API's typed code, else the HTTP status, else what kind of failure it was. */
export function errorReason(error: unknown): string {
  if (error instanceof NetworkError) {
    return "network";
  }

  if (error instanceof ApiError) {
    return error.code ?? `http_${error.status}`;
  }

  return "unknown";
}

const statusOf = (error: unknown): number | null =>
  error instanceof ApiError ? error.status : null;

/** Which part of the app an address belongs to, so one error event serves every list and page. */
export function surfaceOf(pathname: string): ErrorSurface {
  if (/\/posts\//.test(pathname)) {
    return "detail";
  }

  if (/\/pools(\/|$)/.test(pathname)) {
    return "pools";
  }

  if (pathname.startsWith("/collections")) {
    return "collections";
  }

  if (pathname.startsWith("/following")) {
    return "following";
  }

  if (/\/for-you\/?$/.test(pathname)) {
    return "for_you";
  }

  return /^\/[^/]*\/?$/.test(pathname) ? "grid" : "other";
}

/** Where an error shows: the page's Source (null off the Source pages) and which part of the app. */
export function useErrorContext(): { source_id: SourceId | null; surface: ErrorSurface } {
  const { source } = useParams();
  const { pathname } = useLocation();

  return { source_id: isSourceId(source) ? source : null, surface: surfaceOf(pathname) };
}

/**
 * Sends `error:error_state_view` once when an error appears on screen, and `search:tag_limit_block` when the
 * error is the Source's tag limit. The caller keeps rendering the error: this only watches.
 */
export function useErrorStateView(error: unknown, isNextPage = false) {
  const capture = useCapture();
  const context = useErrorContext();
  const reason = errorReason(error);
  const status = statusOf(error);
  const { source_id: sourceId, surface } = context;

  useEffect(() => {
    capture("error:error_state_view", {
      reason,
      http_status: status,
      source_id: sourceId,
      surface,
      is_next_page: isNextPage,
    });

    if (reason === "tag_limit_exceeded") {
      capture("search:tag_limit_block", { source_id: sourceId, surface });
    }
  }, [capture, reason, status, sourceId, surface, isNextPage]);
}

/** A click handler that sends `error:retry_click` for the error on screen, then retries. */
export function useRetryClick(error: unknown, isNextPage = false) {
  const capture = useCapture();
  const { source_id: sourceId, surface } = useErrorContext();
  const reason = errorReason(error);

  return () => {
    capture("error:retry_click", {
      reason,
      source_id: sourceId,
      surface,
      is_next_page: isNextPage,
    });
  };
}
