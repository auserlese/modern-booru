import { useQuery } from "@tanstack/react-query";
import { NavLink } from "react-router";

import { useAccount } from "@/entities/account";
import { feedSummaryQuery } from "@/entities/follow";
import { m } from "@/shared/i18n";
import { cn } from "@/shared/lib/cn";

/** The Following tab of the top bar, with the count of new Posts. The count refreshes on its own and when the tab regains focus. */
export function FollowingNavLink() {
  const { account } = useAccount();
  const summary = useQuery({ ...feedSummaryQuery, enabled: account !== null });
  const count = summary.data?.newCount ?? 0;

  return (
    <NavLink
      to="/following"
      className={({ isActive }) =>
        cn(
          "inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-sm outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50",
          isActive ? "bg-muted font-medium" : "text-muted-foreground"
        )
      }
    >
      {m.nav_following()}
      {count > 0 ? (
        <span
          data-testid="following-badge"
          title={m.nav_following_new({ count: count > 99 ? "99+" : count })}
          className="rounded-full bg-primary px-1.5 font-mono text-[10px] leading-4 font-semibold text-primary-foreground tabular-nums"
        >
          {count > 99 ? "99+" : count}
          <span className="sr-only"> {m.nav_following_new({ count: count > 99 ? "99+" : count })}</span>
        </span>
      ) : null}
    </NavLink>
  );
}
