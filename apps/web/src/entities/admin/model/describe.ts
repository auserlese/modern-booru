import { m } from "~/shared/i18n";
import { describeError } from "~/shared/ui/components/describe-error";

import { AdminError } from "../api/admin-error";
import { StepUpCancelled } from "./step-up";

/** The sentence for a failed admin action, or null when there is nothing to say (the person cancelled the password). */
export function describeAdminError(error: unknown): string | null {
  const cause = error instanceof Error && error.cause !== undefined && !(error instanceof AdminError) ? error.cause : error;

  if (cause instanceof StepUpCancelled) {
    return null;
  }

  if (!(cause instanceof AdminError)) {
    return describeError(cause, "");
  }

  switch (cause.reason) {
    case "forbidden":
      return m.admin_error_forbidden();
    case "last_owner":
      return m.admin_error_last_owner();
    case "escalation_denied":
      return cause.missing.length > 0
        ? m.admin_error_escalation_missing({ permissions: cause.missing.join(", ") })
        : m.admin_error_escalation();
    case "version_conflict":
      return m.admin_error_version_conflict();
    case "not_found":
      return m.admin_error_not_found();
    case "step_up_required":
      return m.admin_error_step_up();
    case "unauthorized":
      return m.error_unauthorized();
    case "invalid":
      return m.admin_error_invalid();
    default:
      return cause.status >= 500 ? m.admin_error_server() : m.error_generic();
  }
}
