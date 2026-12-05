import type { PostCard, TasteGroup, TasteProfile } from "~/shared/api";
import { m } from "~/shared/i18n";
import { cn } from "~/shared/lib/cn";
import { formatMonth } from "~/shared/lib/format";

import {
  CharacterWall,
  Combinations,
  Dislikes,
  RankedRows,
  RecentStrip,
  Rising,
  ThemeTiles,
} from "./sections";
import { focusSentence, RISING_DAYS, type View, voiceActorName } from "./taste-view";

/** A short rule in the category's color, set on the hairline above each section. */
const accents: Record<TasteGroup | "neutral", string> = {
  artist: "before:bg-tag-artist",
  character: "before:bg-tag-character",
  copyright: "before:bg-tag-copyright",
  general: "before:bg-tag-general",
  neutral: "before:bg-muted-foreground/60",
};

/** A section with no box: a hairline above it carrying a short category-colored rule, and a real title. */
export function Panel({
  tone,
  className,
  children,
}: {
  tone: keyof typeof accents;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "relative border-t pt-6 before:absolute before:-top-px before:left-0 before:h-0.5 before:w-12",
        accents[tone],
        "[&_h2]:pb-2 [&_h2]:font-sans [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:tracking-tight [&_h2]:text-foreground [&_h2]:normal-case",
        className
      )}
    >
      {children}
    </div>
  );
}

/** What the liking is made of, as bars sized by share with the category and percentage in them. */
export function Summary({ taste, sourceName }: { taste: TasteProfile; sourceName: string }) {
  return (
    <div className="flex flex-col gap-1.5 text-sm leading-relaxed text-pretty">
      <p className="font-medium">{focusSentence(taste.focus)}</p>
      <p className="text-muted-foreground">
        {m.taste_summary({ liked: taste.liked, disliked: taste.disliked, source: sourceName })}{" "}
        {taste.since ? m.taste_since({ month: formatMonth(taste.since) }) : null}
      </p>
    </div>
  );
}

type Slice = { taste: TasteProfile; view: View };

export function RecentPanel({ view, recent }: { view: View; recent: PostCard[] }) {
  return recent.length > 0 ? (
    <Panel tone="neutral">
      <RecentStrip
        posts={recent}
        view={view}
      />
    </Panel>
  ) : null;
}

export function RisingPanel({ taste, view }: Slice) {
  return taste.rising.length > 0 ? (
    <Panel tone="neutral">
      <Rising
        tags={taste.rising}
        view={view}
        days={RISING_DAYS}
      />
    </Panel>
  ) : null;
}

export function CharactersPanel({ taste, view }: Slice) {
  return taste.leaders.character.length > 0 ? (
    <Panel tone="character">
      <CharacterWall
        title={m.taste_group_character()}
        tags={taste.leaders.character}
        view={view}
      />
    </Panel>
  ) : null;
}

export function ArtistsPanel({ taste, view }: Slice) {
  return taste.leaders.artist.length > 0 ? (
    <Panel tone="artist">
      <RankedRows
        title={m.taste_group_artist()}
        group="artist"
        tags={taste.leaders.artist}
        view={view}
        bar="h-2"
      />
    </Panel>
  ) : null;
}

export function VoiceActorsPanel({ taste, view }: Slice) {
  return taste.leaders.voiceActor.length > 0 ? (
    <Panel tone="artist">
      <RankedRows
        title={m.taste_group_voice_actor()}
        group="artist"
        tags={taste.leaders.voiceActor}
        view={view}
        bar="h-2"
        nameOf={voiceActorName}
      />
    </Panel>
  ) : null;
}

export function SeriesPanel({ taste, view }: Slice) {
  return taste.leaders.copyright.length > 0 ? (
    <Panel tone="copyright">
      <RankedRows
        title={m.taste_group_copyright()}
        group="copyright"
        tags={taste.leaders.copyright}
        view={view}
        bar="h-2"
      />
    </Panel>
  ) : null;
}

export function ThemesPanel({ taste, view }: Slice) {
  return taste.leaders.general.length > 0 ? (
    <Panel tone="general">
      <ThemeTiles
        title={m.taste_group_general()}
        tags={taste.leaders.general}
        view={view}
      />
    </Panel>
  ) : null;
}

export function PairsPanel({ taste, view }: Slice) {
  return taste.pairs.length > 0 ? (
    <Panel tone="neutral">
      <Combinations
        pairs={taste.pairs}
        view={view}
      />
    </Panel>
  ) : null;
}

export function DislikesPanel({ taste, className }: { taste: TasteProfile; className?: string }) {
  return taste.dislikes.length > 0 ? (
    <Panel
      tone="neutral"
      className={className}
    >
      <Dislikes tags={taste.dislikes} />
    </Panel>
  ) : null;
}
