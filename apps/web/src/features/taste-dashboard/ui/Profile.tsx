import type { PostCard } from "~/shared/api";

import {
  ArtistsPanel,
  CharactersPanel,
  DislikesPanel,
  PairsPanel,
  RecentPanel,
  RisingPanel,
  SeriesPanel,
  Summary,
  ThemesPanel,
  VoiceActorsPanel,
} from "./panels";
import { MixStrip } from "./parts";
import type { ProfileProps, View } from "./taste-view";

/** What a ready taste profile says: how the liking splits, what moved lately, then who and what, each name pictured by one of your Favorites, in a panel tinted by its category. */
export function Profile({
  taste,
  sourceName,
  view,
  recent,
}: ProfileProps & { view: View; recent: PostCard[] }) {
  return (
    <div className="flex flex-col gap-12">
      <div className="flex flex-col gap-4">
        <MixStrip mix={taste.mix} />
        <Summary
          taste={taste}
          sourceName={sourceName}
        />
      </div>
      <RecentPanel
        view={view}
        recent={recent}
      />
      <RisingPanel
        taste={taste}
        view={view}
      />
      <CharactersPanel
        taste={taste}
        view={view}
      />
      <div className="grid gap-12 lg:grid-cols-2">
        <ArtistsPanel
          taste={taste}
          view={view}
        />
        <SeriesPanel
          taste={taste}
          view={view}
        />
      </div>
      <ThemesPanel
        taste={taste}
        view={view}
      />
      <div className="grid gap-12 lg:grid-cols-2">
        <VoiceActorsPanel
          taste={taste}
          view={view}
        />
        <PairsPanel
          taste={taste}
          view={view}
        />
        <DislikesPanel
          taste={taste}
          className="lg:col-span-2"
        />
      </div>
    </div>
  );
}
