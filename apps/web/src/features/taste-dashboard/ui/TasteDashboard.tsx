import { useQuery } from "@tanstack/react-query";

import { sourcesQuery } from "~/entities/source";
import { tasteQuery } from "~/entities/taste";
import { m } from "~/shared/i18n";
import { browseHref, historySetupHref } from "~/shared/lib/routes";
import { AppLink } from "~/shared/ui/components/app-link";
import { EmptyState } from "~/shared/ui/components/EmptyState";
import { ErrorState } from "~/shared/ui/components/ErrorState";
import { buttonVariants } from "~/shared/ui/primitives/button";

import { Profile } from "./Profile";
import { TasteSkeleton } from "./TasteSkeleton";
import { useTasteSource } from "../model/use-taste";
import { viewOf } from "./taste-view";

/** What the For You feed has learned about the Account on one Source: favorite artists, characters, series and themes. */
export function TasteDashboard() {
  const source = useTasteSource();
  const sources = useQuery(sourcesQuery).data?.items ?? [];
  const taste = useQuery(tasteQuery(source));
  const sourceName = sources.find((item) => item.id === source)?.name ?? source;
  const shown = taste.data?.ready ? viewOf(taste.data, source) : null;
  return (
    <div className="flex min-w-0 flex-col gap-8">
      {taste.isPending ? <TasteSkeleton /> : null}
      {taste.isError ? (
        <ErrorState
          error={taste.error}
          sourceName={sourceName}
          onRetry={() => void taste.refetch()}
        />
      ) : null}
      {taste.data && !taste.data.ready ? (
        <div className="flex flex-col items-center gap-2">
          <EmptyState
            title={m.for_you_cold_title()}
            body={m.for_you_cold_body({ count: 5, source: sourceName, have: taste.data.liked })}
          />
          <div className="flex flex-wrap justify-center gap-2">
            <AppLink
              to={historySetupHref(source)}
              className={buttonVariants()}
            >
              {m.for_you_cold_history({ source: sourceName })}
            </AppLink>
            <AppLink
              to={browseHref({ source })}
              className={buttonVariants({ variant: "outline" })}
            >
              {m.for_you_cold_browse()}
            </AppLink>
          </div>
        </div>
      ) : null}
      {taste.data && shown ? (
        <Profile
          taste={taste.data}
          source={source}
          sourceName={sourceName}
          view={shown.view}
          recent={shown.recent}
        />
      ) : null}
    </div>
  );
}
