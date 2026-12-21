import { useEffect, useRef } from "react";
import { parse } from "@unibooru/query";
import { useLocation, useParams } from "react-router";

import { useAccount, usePreferences } from "~/entities/account";
import { riskyRatings, useCapture, withAnalytics } from "~/shared/analytics";
import { getLocale } from "~/shared/i18n";
import { isSourceId } from "~/shared/lib/routes";

/**
 * Keeps PostHog's context current. The super-properties (language, account, Safe mode, build) ride on every event
 * and are registered again whenever one changes. A `$pageview` is sent for each navigation after the first: the
 * bootstrap script sent the first at once, and the SDK's own detection is off so each carries the address it was for.
 */
export function AnalyticsContext() {
  const { preferences, safeModeLocked } = usePreferences();
  const { account } = useAccount();
  const { pathname, search } = useLocation();
  const { source } = useParams();
  const capture = useCapture();
  const landed = useRef<string | null>(null);
  const locale = getLocale();
  const isAccount = account !== null;
  const safeMode = preferences.safeMode;

  useEffect(() => {
    withAnalytics((posthog) => {
      posthog.register({
        app_locale: locale,
        is_account: isAccount,
        safe_mode: safeMode,
        safe_mode_locked: safeModeLocked,
        app_version: String(import.meta.env.VITE_APP_VERSION ?? "dev"),
      });
    });
  }, [locale, isAccount, safeMode, safeModeLocked]);

  useEffect(() => {
    const here = `${pathname}${search}`;

    // The first address was sent by the bootstrap script; a repeat run for the same address (Strict Mode) is not a navigation.
    if (landed.current === here) {
      return;
    }

    const isLanding = landed.current === null;

    landed.current = here;

    if (isLanding) {
      // A visit that lands on a search for a rating Safe mode never returns (a shared link): it is a block of its own kind, once.
      const ratings = riskyRatings(parse(new URLSearchParams(search).get("q") ?? "").query);

      if (safeMode && ratings.length > 0 && isSourceId(source)) {
        capture("safety:rating_filter_block", {
          source_id: source,
          requested_rating: ratings.join(","),
          via: "url",
          is_account: isAccount,
          safe_mode_locked: safeModeLocked,
        });
      }

      return;
    }

    withAnalytics((posthog) => {
      posthog.capture("$pageview");
    });
    // Only a navigation is a reason to run again; the rest is read as it stands.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, search]);

  return null;
}
