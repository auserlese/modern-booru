import { cn } from "@/shared/lib/cn";

const base =
  "inline-flex size-7 items-center justify-center rounded-[2px] border border-white/7 bg-[rgba(8,8,10,0.55)] text-[rgba(232,230,224,0.65)] outline-none backdrop-blur-[6px] hover:text-[#e8e6e0] focus-visible:ring-2 focus-visible:ring-ring aria-pressed:text-primary aria-disabled:cursor-not-allowed aria-disabled:opacity-45";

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
        className={cn(base, "pointer-events-auto")}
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
      className={cn(base, "pointer-events-auto")}
    >
      {children}
    </button>
  );
}
