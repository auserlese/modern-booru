import { ApiError } from "~/shared/api";

export type AdminErrorReason =
  | "unauthorized"
  | "forbidden"
  | "step_up_required"
  | "last_owner"
  | "escalation_denied"
  | "version_conflict"
  | "not_found"
  | "invalid";

type Body = { code: string; message: string };

const MISSING = /\(missing ([^)]+)\)/;

function reasonOf(status: number, { code, message }: Body): AdminErrorReason | undefined {
  switch (code) {
    case "step_up_required":
    case "unauthorized":
    case "not_found":
      return code;
    case "forbidden":
      return MISSING.test(message) ? "escalation_denied" : "forbidden";
    case "conflict":
      return /owner/i.test(message) ? "last_owner" : "version_conflict";
    default:
      return status === 400 ? "invalid" : undefined;
  }
}

/**
 * A refusal of an admin endpoint. The API answers `{ code, message }`; `reason` is the case the UI explains. A 409
 * `conflict` is either the last-owner guard or a stale settings version, and an escalation is a 403 `forbidden` that
 * names what is missing, so both are told apart by their message.
 */
export class AdminError extends ApiError {
  readonly reason: AdminErrorReason | undefined;
  readonly missing: string[];

  constructor(status: number, statusText: string, body: Body | undefined) {
    super(status, statusText);
    this.name = "AdminError";
    this.reason = body ? reasonOf(status, body) : undefined;
    this.missing =
      body
        ?.message.match(MISSING)?.[1]
        ?.split(",")
        .map((part) => part.trim()) ?? [];
  }
}

export function parseAdminErrorBody(text: string | undefined): Body | undefined {
  if (!text) {
    return undefined;
  }

  try {
    const body: unknown = JSON.parse(text);

    return typeof body === "object" &&
      body !== null &&
      "code" in body &&
      typeof body.code === "string" &&
      "message" in body &&
      typeof body.message === "string"
      ? { code: body.code, message: body.message }
      : undefined;
  } catch {
    return undefined;
  }
}

export const adminReason = (error: unknown): AdminErrorReason | undefined =>
  error instanceof AdminError ? error.reason : undefined;
