import { cn } from "~/shared/lib/cn";

/** A catalog entry as the policy writes it, `resource:action`, with the colon dimmed so both halves scan. */
export function PermissionKey({
  resource,
  action,
  className,
}: {
  resource: string;
  action: string;
  className?: string;
}) {
  return (
    <code className={cn("font-mono text-[12px] whitespace-nowrap text-foreground", className)}>
      {resource}
      <span className="text-subtle">:</span>
      {action}
    </code>
  );
}
