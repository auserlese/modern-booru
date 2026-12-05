import { LuSparkles } from "react-icons/lu";

import type { SourceId } from "~/shared/api";
import { m } from "~/shared/i18n";
import { forYouHref } from "~/shared/lib/routes";
import { AppNavLink } from "~/shared/ui/components/app-link";
import { navPill, tabLink } from "~/shared/ui/components/nav-pill";

/** The For You tab of the top bar, on the Source the reader is on. */
export function ForYouNavLink({ source, variant = "pill" }: { source: SourceId; variant?: "pill" | "tab" }) {
  return (
    <AppNavLink
      to={forYouHref(source)}
      className={variant === "pill" ? navPill : tabLink}
    >
      {variant === "tab" ? <LuSparkles aria-hidden /> : null}
      {m.nav_for_you()}
    </AppNavLink>
  );
}
