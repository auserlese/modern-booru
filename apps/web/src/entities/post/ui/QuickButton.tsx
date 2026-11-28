import { cn } from "~/shared/lib/cn";

import { quickButtonBase } from "./quick-button-class";

/**
 * One of the glass buttons in a tile's hover overlay. It is a link when it has an `href` (a download), else a
 * button. A button that cannot act stays, aria-disabled, and says why in its title.
 */
export function QuickButton({
  label,
  why,
  pressed,
  onClick,
  href,
  children,
}: {
  label: string;
  /** Why it cannot act right now; it replaces the title and disables the button. */
  why?: string;
  pressed?: boolean;
  onClick?: () => void;
  href?: string;
  children: React.ReactNode;
}) {
  if (href !== undefined) {
    return (
      <a
        href={href}
        download
        aria-label={label}
        title={label}
        className={cn(quickButtonBase, "pointer-events-auto")}
      >
        {children}
      </a>
    );
  }

  return (
    <button
      type="button"
      aria-label={label}
      title={why ?? label}
      aria-pressed={pressed}
      aria-disabled={why !== undefined || undefined}
      onClick={() => {
        if (why === undefined) {
          onClick?.();
        }
      }}
      className={cn(quickButtonBase, "pointer-events-auto")}
    >
      {children}
    </button>
  );
}
