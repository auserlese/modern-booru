import type { ReactElement } from "react";
import { LuGithub, LuShieldCheck } from "react-icons/lu";

import { m } from "~/shared/i18n";
import { AppLink } from "~/shared/ui/components/app-link";
import { cn } from "~/shared/lib/cn";
import { Popover, PopoverContent, PopoverTrigger } from "~/shared/ui/primitives/popover";

export const REPO_URL = "https://github.com/auserlese/modern-booru";

/**
 * The one explanation of why this server only shows safe content, and the way out: self-host Unibooru.
 * Shown inline (rating filter, empty search), or in `SafeModeCtaPopover` from a control that is locked.
 */
export function SafeModeCta({ className, bare = false }: { className?: string; bare?: boolean }) {
  return (
    <div
      data-testid="safe-mode-cta"
      className={cn(
        "flex flex-col gap-3 text-left",
        !bare && "rounded-lg border bg-card p-3.5",
        className
      )}
    >
      <div className="flex items-start gap-2.5">
        <LuShieldCheck
          size={18}
          aria-hidden
          className="mt-0.5 shrink-0 text-primary"
        />
        <div className="flex flex-col gap-1">
          <p className="text-sm font-semibold">{m.safe_cta_title()}</p>
          <p className="text-[13px] leading-normal text-muted-foreground">{m.safe_cta_body()}</p>
        </div>
      </div>
      <a
        href={REPO_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex h-9 items-center justify-center gap-2 self-stretch rounded-lg bg-primary px-3 text-[13px] font-medium text-primary-foreground outline-none hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring/60 min-[480px]:self-start"
      >
        <LuGithub
          size={16}
          aria-hidden
        />
        {m.safe_cta_action()}
      </a>
    </div>
  );
}

/** Opens the explanation on a tap or click of `trigger`, in a popover that never outgrows a 360px screen. */
export function SafeModeCtaPopover({
  trigger,
  className,
  onOpenChange,
}: {
  trigger: ReactElement<Record<string, unknown>>;
  className?: string;
  onOpenChange?: (open: boolean) => void;
}) {
  return (
    <Popover onOpenChange={onOpenChange}>
      <PopoverTrigger render={trigger} />
      <PopoverContent
        align="end"
        className={cn("w-[min(22rem,calc(100vw-1.5rem))] p-3.5", className)}
      >
        <SafeModeCta bare />
      </PopoverContent>
    </Popover>
  );
}

/** For a visitor on a server that does not lock Safe mode: the way to a rating Safe mode hides is an account. */
export function SafeModeSignInHint({ className }: { className?: string }) {
  return (
    <p
      data-testid="safe-mode-signin-hint"
      className={cn("text-[13px] leading-normal text-muted-foreground", className)}
    >
      {m.safe_hint_guest()}{" "}
      <AppLink
        to="/login"
        className="font-medium text-primary underline underline-offset-2"
      >
        {m.safe_hint_guest_action()}
      </AppLink>
    </p>
  );
}
