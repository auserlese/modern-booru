import { LuCircleAlert } from "react-icons/lu";

import { cn } from "~/shared/lib/cn";

import { describeAdminError } from "../model/describe";

/** Why the server refused the last change, in words; nothing when it was not refused or the person cancelled. */
export function Refusal({ error, className }: { error: unknown; className?: string }) {
  const message = error ? describeAdminError(error) : null;

  return message ? (
    <p
      role="alert"
      className={cn(
        "mt-3 flex items-start gap-2 rounded-lg border border-destructive/35 bg-destructive/8 px-3 py-2 text-[13px] text-pretty text-destructive",
        className
      )}
    >
      <LuCircleAlert
        aria-hidden
        className="mt-0.5 size-4 shrink-0"
      />
      {message}
    </p>
  ) : null;
}
