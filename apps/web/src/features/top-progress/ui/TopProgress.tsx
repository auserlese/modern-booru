import { m } from "~/shared/i18n";
import { cn } from "~/shared/lib/cn";

import { TOP_PROGRESS_TIMING, useTopProgress } from "../model/use-top-progress";

/** A thin, fixed top-edge progress bar for route navigation feedback.
 *  Mounted once in the root and driven by React Router's navigation state,
 *  so it shows while route modules and loaders download.
 *
 *  The bar is intentionally decorative in reduced-motion mode (it pulses at
 *  full width) so it does not announce a fake percentage to assistive tech.
 *  Otherwise it exposes a live `role="progressbar"` with the animated value. */
export function TopProgress({ pending }: { pending: boolean }) {
  const { value, visible, reducedMotion } = useTopProgress(pending);

  return (
    <div
      role={visible && !reducedMotion ? "progressbar" : undefined}
      aria-label={visible && !reducedMotion ? m.top_progress_label() : undefined}
      aria-hidden={reducedMotion || !visible ? "true" : undefined}
      aria-valuemin={reducedMotion || !visible ? undefined : 0}
      aria-valuemax={reducedMotion || !visible ? undefined : 100}
      aria-valuenow={reducedMotion || !visible ? undefined : Math.round(value)}
      className={cn(
        "pointer-events-none fixed top-0 inset-x-0 z-[60] h-[2px] origin-left bg-primary opacity-0",
        "shadow-[0_0_10px_var(--primary)]",
        visible && "opacity-100",
        reducedMotion && visible && "animate-pulse"
      )}
      style={{
        transform: reducedMotion ? undefined : `scaleX(${value / 100})`,
        transition: visible
          ? "opacity 150ms ease"
          : `opacity ${TOP_PROGRESS_TIMING.FADE_DURATION}ms ease`,
      }}
    />
  );
}
