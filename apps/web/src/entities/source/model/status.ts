import type { CredentialStatus, SourceInfo } from "~/shared/api";
import { m } from "~/shared/i18n";

/** Where a Source stands for this visitor: whether it can be read, and with whose key. */
export type SourceStatus =
  | { kind: "none" }
  | { kind: "connected"; user: string; expiresAt: string | null }
  | { kind: "server" }
  | { kind: "required" }
  | { kind: "anonymous" };

export function sourceStatus(source: SourceInfo, credential: CredentialStatus | undefined): SourceStatus {
  if (credential) {
    return { kind: "connected", user: credential.user, expiresAt: credential.expiresAt };
  }

  if (source.auth === "none") {
    return { kind: "none" };
  }

  if (source.serverKey) {
    return { kind: "server" };
  }

  return source.auth === "required" ? { kind: "required" } : { kind: "anonymous" };
}

/** Whether browsing this Source works right now. A Source that wants a key and has none answers with the empty state instead. */
export const isReadable = (status: SourceStatus) => status.kind !== "required";

export function describeStatus(status: SourceStatus): string {
  if (status.kind === "connected") {
    return m.source_status_connected({ user: status.user });
  }

  const labels = {
    none: m.source_status_none,
    server: m.source_status_server,
    required: m.source_status_required,
    anonymous: m.source_status_anonymous,
  } satisfies Record<Exclude<SourceStatus["kind"], "connected">, () => string>;

  return labels[status.kind]();
}
