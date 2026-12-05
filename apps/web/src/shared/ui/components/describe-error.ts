import { ApiError, NetworkError } from "~/shared/api";
import { m } from "~/shared/i18n";

/** The sentence the user reads for a failed request. Typed API errors each get their own. */
export function describeError(error: unknown, sourceName: string): string {
  if (error instanceof NetworkError) {
    return m.error_network();
  }

  if (error instanceof ApiError && error.body) {
    switch (error.body.code) {
      case "upstream_rate_limited":
        return error.body.retryAfterSeconds
          ? m.error_upstream_rate_limited_after({
              source: sourceName,
              seconds: error.body.retryAfterSeconds,
            })
          : m.error_upstream_rate_limited({ source: sourceName });
      case "upstream_unavailable":
        return m.error_upstream_unavailable({ source: sourceName });
      case "upstream_timeout":
        return m.error_upstream_timeout({ source: sourceName });
      case "tag_limit_exceeded":
        return error.body.terms?.length
          ? m.error_tag_limit_terms({ source: sourceName, terms: error.body.terms.join(", ") })
          : m.error_tag_limit_exceeded({ source: sourceName });
      case "invalid_query":
        return m.error_invalid_query({ terms: (error.body.terms ?? []).join(", ") });
      case "unsupported_query":
        return m.error_unsupported_query({
          source: sourceName,
          terms: (error.body.terms ?? []).join(", "),
        });
      case "not_found":
        return m.error_not_found();
      case "invalid_cursor":
        return m.error_invalid_cursor();
      case "unknown_source":
        return m.error_unknown_source();
      case "credentials_required":
        return m.error_credentials_required({ source: sourceName });
      case "credentials_unsupported":
        return m.error_credentials_unsupported({ source: sourceName });
      case "forbidden":
        return m.error_forbidden();
      case "unauthorized":
        return m.error_unauthorized();
      case "step_up_required":
        return m.error_step_up_required();
      case "adult_confirmation_required":
        return m.error_adult_confirmation_required();
      case "too_many_requests":
        return m.error_too_many_requests();
      case "conflict":
        return m.error_conflict();
      case "limit_reached":
        return m.error_limit_reached();
      case "unsupported_capability":
        return m.error_unsupported_capability({ source: sourceName });
      case "saving_unavailable":
        return m.error_saving_unavailable();
      case "upstream_rejected":
        return m.error_upstream_rejected({ source: sourceName });
      case "reverse_search_unavailable":
        return m.error_reverse_search_unavailable({ source: sourceName });
    }
  }

  return m.error_generic();
}
