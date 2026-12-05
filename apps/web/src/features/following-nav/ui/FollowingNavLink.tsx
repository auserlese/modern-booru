import { LuUserCheck } from "react-icons/lu";
import { useQuery } from "@tanstack/react-query";

import { useAccount } from "~/entities/account";
import { feedSummaryQuery } from "~/entities/follow";
import { m } from "~/shared/i18n";
import { navPill, tabLink } from "~/shared/ui/components/nav-pill";
import { AppNavLink } from "~/shared/ui/components/app-link";

/** The Following tab of the top bar, with the count of new Posts. The count refreshes on its own and when the tab regains focus. */
export function FollowingNavLink({ variant = "pill" }: { variant?: "pill" | "tab" }) {
  const { account } = useAccount();
  const summary = useQuery({ ...feedSummaryQuery, enabled: account !== null });
  const count = summary.data?.newCount ?? 0;

  return (
    <AppNavLink
      to="/following"
      className={variant === "pill" ? navPill : tabLink}
    >
      {variant === "tab" ? <LuUserCheck aria-hidden /> : null}
      {m.nav_following()}
      {count > 0 ? (
        <span
          data-testid="following-badge"
          title={m.nav_following_new({ count: count > 99 ? "99+" : count })}
          className={variant === "tab" ? "absolute top-1.5 left-1/2 ml-2 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 font-mono text-[9.5px] text-[#0a0a0b] tabular-nums" : "inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-primary px-[5px] font-mono text-[10.5px] text-[#0a0a0b] tabular-nums"}
        >
          {count > 99 ? "99+" : count}
          <span className="sr-only"> {m.nav_following_new({ count: count > 99 ? "99+" : count })}</span>
        </span>
      ) : null}
    </AppNavLink>
  );
}
