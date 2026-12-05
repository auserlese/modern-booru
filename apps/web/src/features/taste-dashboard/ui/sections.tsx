import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { LuChevronDown, LuChevronLeft, LuChevronRight } from "react-icons/lu";

import { tasteLikedQuery } from "~/entities/taste";
import { categoryText } from "~/entities/tag";
import type { PostCard, TasteAffinity, TasteGroup, TasteProfile } from "~/shared/api";
import { m } from "~/shared/i18n";
import { cn } from "~/shared/lib/cn";
import { tagLabel } from "~/shared/lib/format";
import { browseHref } from "~/shared/lib/routes";
import { AppLink } from "~/shared/ui/components/app-link";
import { SettingsSection } from "~/shared/ui/components/SettingsSection";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "~/shared/ui/primitives/collapsible";
import { Skeleton } from "~/shared/ui/primitives/skeleton";

import { Bar, CoverImage, TagLink } from "./parts";
import { type View, wallSize } from "./taste-view";

const postsLabel = (count: number) => (count === 1 ? m.taste_post_one() : m.taste_posts({ count }));

/** How many images a drawer shows, so its skeleton has the same number of cells. */
const LIKED_SHOWN = 8;

/** How many theme tiles show: two rows of three, so each is wide enough to read as a picture. */
const THEME_TILES = 6;

/** How many tags the Leaning-into rows list, the large tile being one of them. */
const RISING_ROWS = 6;

/** How many rows a ranked list shows. */
const RANKED_ROWS = 6;

const focusRing = "outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

/** A Favorite that opens its Post over the page. */
export function PostTile({
  post,
  view,
  sizes,
  className,
}: {
  post: PostCard;
  view: View;
  sizes: string;
  className?: string;
}) {
  return (
    <AppLink
      to={view.hrefFor(post.id)}
      state={{ overlay: true }}
      preventScrollReset
      aria-label={m.taste_recent_open({ id: post.sourceId })}
      className={cn(
        "group block size-full overflow-hidden rounded-md border bg-muted",
        focusRing,
        className
      )}
    >
      <CoverImage
        post={post}
        sizes={sizes}
        mark="badge"
        className="transition-transform duration-300 ease-(--ease-out-expo) group-hover:scale-[1.04] motion-reduce:transition-none"
      />
    </AppLink>
  );
}

/** Whether a row that scrolls sideways sits at its start or at its end. */
const edgesOf = (el: HTMLElement) => ({
  start: el.scrollLeft <= 1,
  end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 1,
});

/** The newest Favorites in a row that pages sideways, a screen of six at a time, each opening its Post. */
export function RecentStrip({ posts, view }: { posts: readonly PostCard[]; view: View }) {
  const rail = useRef<HTMLUListElement>(null);
  const [edges, setEdges] = useState({ start: true, end: false });

  useEffect(() => {
    if (rail.current) {
      setEdges(edgesOf(rail.current));
    }
  }, []);

  const step = (direction: 1 | -1) => {
    const el = rail.current;

    if (el) {
      const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

      el.scrollBy({ left: direction * el.clientWidth, behavior: reduced ? "auto" : "smooth" });
    }
  };
  const arrow =
    "flex size-8 items-center justify-center rounded-full border text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-35 pointer-coarse:size-11";

  return (
    <div className="relative">
      <SettingsSection title={m.taste_recent_title()}>
        <ul
          ref={rail}
          onScroll={(event) => setEdges(edgesOf(event.currentTarget))}
          className="flex snap-x snap-mandatory gap-2 overflow-x-auto py-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {posts.map((post) => (
            <li
              key={post.id}
              className="aspect-[4/5] w-[calc((100%-1rem)/3)] shrink-0 snap-start sm:w-[calc((100%-2.5rem)/6)]"
            >
              <PostTile
                post={post}
                view={view}
                sizes="180px"
              />
            </li>
          ))}
        </ul>
      </SettingsSection>
      {posts.length > 3 ? (
        <div className="absolute top-0 right-0 flex gap-1.5">
          <button
            type="button"
            aria-label={m.taste_carousel_prev_page()}
            disabled={edges.start}
            onClick={() => step(-1)}
            className={arrow}
          >
            <LuChevronLeft size={16} />
          </button>
          <button
            type="button"
            aria-label={m.taste_carousel_next_page()}
            disabled={edges.end}
            onClick={() => step(1)}
            className={arrow}
          >
            <LuChevronRight size={16} />
          </button>
        </div>
      ) : null}
    </div>
  );
}

/** The tags the last weeks leaned into: the strongest in a large tile, all of them as rows beside it, and a click on a row puts that tag in the tile. */
export function Rising({
  tags,
  view,
  days,
}: {
  tags: readonly TasteAffinity[];
  view: View;
  days: number;
}) {
  const rows = tags.slice(0, RISING_ROWS);
  const [chosen, setChosen] = useState(rows[0]?.name);
  const lead = rows.find((tag) => tag.name === chosen) ?? rows[0];
  const top = rows[0]?.affinity ?? 1;

  return (
    <SettingsSection title={m.taste_rising_title({ days })}>
      <div className="grid items-stretch gap-6 py-3 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        {lead ? (
          <div className="aspect-[4/3]">
            <CarouselTile
              key={lead.name}
              tag={lead}
              view={view}
              large
            />
          </div>
        ) : null}
        <ul className="flex flex-col divide-y rounded-md lg:h-full">
          {rows.map((tag) => {
            const [cover] = view.postsOf(tag.name);
            const selected = tag.name === lead?.name;

            return (
              <li
                key={tag.name}
                className="flex lg:min-h-0 lg:flex-1"
              >
                <button
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setChosen(tag.name)}
                  className={cn(
                    "grid w-full grid-cols-[3rem_minmax(0,1fr)_auto] items-center gap-x-3 rounded-md px-2 py-2 text-left transition-colors hover:bg-muted/60",
                    selected && "bg-muted",
                    focusRing
                  )}
                >
                  <span
                    aria-hidden
                    className="size-12 overflow-hidden rounded-lg bg-muted"
                  >
                    {cover ? (
                      <CoverImage
                        post={cover}
                        sizes="48px"
                      />
                    ) : null}
                  </span>
                  <span className="flex min-w-0 flex-col gap-1.5">
                    <span
                      className={cn("truncate text-sm font-medium", categoryText[tag.category])}
                    >
                      {tagLabel(tag.name)}
                    </span>
                    <Bar
                      value={tag.affinity / top}
                      category={tag.category === "meta" ? "general" : tag.category}
                    />
                  </span>
                  <span className="font-mono text-[11px] text-subtle tabular-nums">
                    {postsLabel(tag.posts)}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </SettingsSection>
  );
}

/** A name over its still, linking to the search for it. The name sits on a scrim when there is an image. */
export function NameTile({
  tag,
  view,
  large = false,
  className,
}: {
  tag: TasteAffinity;
  view: View;
  large?: boolean;
  className?: string;
}) {
  const [cover] = view.postsOf(tag.name);

  return (
    <AppLink
      to={browseHref({ source: view.source, q: tag.name })}
      className={cn(
        "group relative flex size-full flex-col justify-end overflow-hidden rounded-md border bg-muted p-2.5",
        focusRing,
        className
      )}
    >
      {cover ? (
        <>
          <span
            aria-hidden
            className="absolute inset-0 transition-transform duration-500 ease-(--ease-out-expo) group-hover:scale-[1.04] motion-reduce:transition-none"
          >
            <CoverImage
              post={cover}
              sizes={large ? "440px" : "220px"}
              mark="badge"
            />
          </span>
          <span
            aria-hidden
            className="absolute inset-x-0 bottom-0 h-3/5 bg-[linear-gradient(180deg,transparent,rgba(0,0,0,0.82))]"
          />
        </>
      ) : null}
      <span
        className={cn(
          "relative flex min-w-0 flex-col",
          cover ? "text-[#f1efe9]" : categoryText[tag.category]
        )}
      >
        <span className={cn("truncate font-medium", large ? "text-lg" : "text-[13px]")}>
          {tagLabel(tag.name)}
        </span>
        <span
          className={cn(
            "font-mono text-[10.5px] tabular-nums",
            cover ? "text-[rgba(241,239,233,0.7)]" : "text-subtle"
          )}
        >
          {postsLabel(tag.posts)}
        </span>
      </span>
    </AppLink>
  );
}

/** One name as a tile that is its own carousel: your liked Posts with that tag, swiped or stepped, under the name. */
export function CarouselTile({
  tag,
  view,
  large,
}: {
  tag: TasteAffinity;
  view: View;
  large: boolean;
}) {
  const posts = view.postsOf(tag.name);
  const rail = useRef<HTMLUListElement>(null);
  const [index, setIndex] = useState(0);

  if (posts.length === 0) {
    return (
      <NameTile
        tag={tag}
        view={view}
        large={large}
      />
    );
  }

  const go = (to: number) => {
    const el = rail.current;

    if (el) {
      const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

      el.scrollTo({ left: to * el.clientWidth, behavior: reduced ? "auto" : "smooth" });
    }
  };
  const arrow =
    "absolute top-1/2 z-10 flex size-8 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-[#f1efe9] opacity-0 outline-none backdrop-blur-sm transition-opacity hover:bg-black/75 focus-visible:opacity-100 focus-visible:ring-3 focus-visible:ring-ring/50 group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:hidden disabled:hidden";

  return (
    <div className="group relative size-full overflow-hidden rounded-md border bg-muted">
      <ul
        ref={rail}
        onScroll={(event) => {
          const el = event.currentTarget;

          setIndex(Math.round(el.scrollLeft / el.clientWidth));
        }}
        className="flex size-full snap-x snap-mandatory overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {posts.map((post) => (
          <li
            key={post.id}
            className="size-full shrink-0 snap-center"
          >
            <PostTile
              post={post}
              view={view}
              sizes={large ? "440px" : "300px"}
              className="rounded-none border-0"
            />
          </li>
        ))}
      </ul>
      <span
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 h-3/5 bg-[linear-gradient(180deg,transparent,rgba(0,0,0,0.82))]"
      />
      <AppLink
        to={browseHref({ source: view.source, q: tag.name })}
        className="absolute bottom-2.5 left-2.5 flex max-w-[calc(100%-4.5rem)] flex-col rounded-xs text-[#f1efe9] outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <span
          className={cn("truncate font-medium hover:underline", large ? "text-lg" : "text-[13px]")}
        >
          {tagLabel(tag.name)}
        </span>
        <span className="font-mono text-[10.5px] text-[rgba(241,239,233,0.7)] tabular-nums">
          {postsLabel(tag.posts)}
        </span>
      </AppLink>
      {posts.length > 1 ? (
        <>
          <button
            type="button"
            aria-label={m.taste_carousel_prev()}
            disabled={index === 0}
            onClick={() => go(index - 1)}
            className={cn(arrow, "left-2")}
          >
            <LuChevronLeft size={16} />
          </button>
          <button
            type="button"
            aria-label={m.taste_carousel_next()}
            disabled={index === posts.length - 1}
            onClick={() => go(index + 1)}
            className={cn(arrow, "right-2")}
          >
            <LuChevronRight size={16} />
          </button>
          <span
            aria-hidden
            className="pointer-events-none absolute right-2.5 bottom-3 flex gap-1"
          >
            {posts.map((post, at) => (
              <span
                key={post.id}
                className={cn(
                  "size-1.5 rounded-full bg-[#f1efe9] transition-opacity",
                  at === index ? "opacity-100" : "opacity-40"
                )}
              />
            ))}
          </span>
        </>
      ) : null}
    </div>
  );
}

/** Characters as a wall: the one the algorithm weighs most is the large tile, which the info button says. Each tile pages through your liked Posts of that character. */
export function CharacterWall({
  title,
  tags,
  view,
}: {
  title: string;
  tags: readonly TasteAffinity[];
  view: View;
}) {
  const shown = tags.slice(0, wallSize(tags.length));
  const lead = shown.length >= 5;

  return (
    <SettingsSection
      title={title}
      info={{ label: m.taste_info_label(), body: m.taste_characters_info() }}
    >
      <ul className="grid grid-cols-2 gap-2 py-3 sm:grid-cols-4">
        {shown.map((tag, index) => (
          <li
            key={tag.name}
            className={cn("aspect-square", lead && index === 0 && "col-span-2 row-span-2")}
          >
            <CarouselTile
              tag={tag}
              view={view}
              large={lead && index === 0}
            />
          </li>
        ))}
      </ul>
    </SettingsSection>
  );
}

/** The Posts you liked that carry a name, under its row. The few the profile shipped show at once; opening asks for the rest. */
function LikedDrawer({
  tags,
  label,
  count,
  view,
  open,
  onOpenChange,
  children,
}: {
  tags: readonly string[];
  label: string;
  count: number;
  view: View;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: React.ReactNode;
}) {
  const liked = useQuery({ ...tasteLikedQuery(view.source, tags), enabled: open });
  const posts = liked.data?.items;

  return (
    <Collapsible
      className="py-2.5"
      open={open}
      onOpenChange={onOpenChange}
    >
      <div className="flex items-center gap-1">
        <div className="min-w-0 flex-1">{children}</div>
        {count > 0 ? (
          <CollapsibleTrigger
            aria-label={m.taste_show_favorites({ tag: label })}
            className="group flex size-8 shrink-0 items-center justify-center rounded-full text-subtle outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:size-11"
          >
            <LuChevronDown
              size={16}
              className="transition-transform duration-200 group-data-[panel-open]:rotate-180"
            />
          </CollapsibleTrigger>
        ) : null}
      </div>
      <CollapsibleContent
        keepMounted={false}
        className="h-(--collapsible-panel-height) overflow-hidden transition-[height] duration-250 ease-(--ease-out-expo) data-[ending-style]:h-0 data-[starting-style]:h-0 motion-reduce:transition-none"
      >
        {liked.isError ? (
          <p className="flex items-center gap-3 pt-3 text-xs text-muted-foreground">
            {m.taste_liked_error()}
            <button
              type="button"
              onClick={() => void liked.refetch()}
              className="rounded-xs underline underline-offset-2 outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              {m.taste_liked_retry()}
            </button>
          </p>
        ) : (
          <ul
            className="grid grid-cols-4 gap-1.5 pt-3"
            aria-busy={posts === undefined}
          >
            {posts
              ? posts.map((post) => (
                  <li
                    key={post.id}
                    className="aspect-square"
                  >
                    <PostTile
                      post={post}
                      view={view}
                      sizes="100px"
                    />
                  </li>
                ))
              : Array.from({ length: Math.min(count, LIKED_SHOWN) }, (_, index) => (
                  <li
                    key={index}
                    className="aspect-square"
                  >
                    <Skeleton className="size-full" />
                  </li>
                ))}
          </ul>
        )}
        {liked.data && liked.data.total > liked.data.items.length ? (
          <p className="pt-2 font-mono text-[11px] text-subtle">
            {m.taste_liked_shown({ shown: liked.data.items.length, total: liked.data.total })}
          </p>
        ) : null}
      </CollapsibleContent>
    </Collapsible>
  );
}

/** Artists or series as ranked rows: a still of a Favorite, the name over a bar of how much, and a drawer of more Favorites. */
export function RankedRows({
  title,
  group,
  tags,
  view,
  bar,
  nameOf,
}: {
  title: string;
  group: TasteGroup;
  tags: readonly TasteAffinity[];
  view: View;
  bar?: string;
  /** How a name is written, when it is not the tag's own label. */
  nameOf?: (name: string) => string;
}) {
  const rows = tags.slice(0, RANKED_ROWS);
  const top = rows[0]?.affinity ?? 1;
  const [openName, setOpenName] = useState<string | null>(null);

  return (
    <SettingsSection title={title}>
      {rows.map((tag) => {
        const posts = view.postsOf(tag.name);
        const [cover] = posts;

        return (
          <LikedDrawer
            key={tag.name}
            tags={[tag.name]}
            label={tagLabel(tag.name)}
            count={tag.posts}
            view={view}
            open={openName === tag.name}
            onOpenChange={(open) => setOpenName(open ? tag.name : null)}
          >
            <div className="grid grid-cols-[2.75rem_minmax(0,1fr)_auto] items-center gap-x-3">
              <span
                aria-hidden
                className="size-11 overflow-hidden rounded-md border bg-muted"
              >
                {cover ? (
                  <CoverImage
                    post={cover}
                    sizes="44px"
                  />
                ) : null}
              </span>
              <span className="flex min-w-0 flex-col gap-1.5">
                <TagLink
                  tag={tag}
                  source={view.source}
                  label={nameOf?.(tag.name)}
                  className="truncate text-sm font-medium"
                />
                <Bar
                  value={tag.affinity / top}
                  category={group}
                  className={bar}
                />
              </span>
              <span className="font-mono text-[11px] text-subtle tabular-nums">
                {postsLabel(tag.posts)}
              </span>
            </div>
          </LikedDrawer>
        );
      })}
    </SettingsSection>
  );
}

/** Pairs of tags liked together, each with the Favorites that carry both. */
export function Combinations({ pairs, view }: { pairs: TasteProfile["pairs"]; view: View }) {
  const [openKey, setOpenKey] = useState<string | null>(null);

  return (
    <SettingsSection title={m.taste_pairs()}>
      {pairs.map((pair) => {
        const posts = view.postsOf(`${pair.a.name}|${pair.b.name}`);
        const [cover] = posts;

        return (
          <LikedDrawer
            key={`${pair.a.name}|${pair.b.name}`}
            tags={[pair.a.name, pair.b.name]}
            label={`${tagLabel(pair.a.name)} + ${tagLabel(pair.b.name)}`}
            count={pair.posts}
            view={view}
            open={openKey === `${pair.a.name}|${pair.b.name}`}
            onOpenChange={(open) => setOpenKey(open ? `${pair.a.name}|${pair.b.name}` : null)}
          >
            <div className="grid grid-cols-[2.75rem_minmax(0,1fr)_auto] items-center gap-x-3">
              <span
                aria-hidden
                className="size-11 overflow-hidden rounded-md border bg-muted"
              >
                {cover ? (
                  <CoverImage
                    post={cover}
                    sizes="44px"
                  />
                ) : null}
              </span>
              <span className="min-w-0 text-sm">
                <TagLink
                  tag={pair.a}
                  source={view.source}
                />
                <span className="text-subtle"> + </span>
                <TagLink
                  tag={pair.b}
                  source={view.source}
                />
              </span>
              <span className="font-mono text-[11px] text-subtle tabular-nums">
                {postsLabel(pair.posts)}
              </span>
            </div>
          </LikedDrawer>
        );
      })}
    </SettingsSection>
  );
}

/** Themes as a quiet row of chips: a small still of a Favorite, the name and how many Posts. */
export function ThemeChips({
  title,
  tags,
  view,
}: {
  title: string;
  tags: readonly TasteAffinity[];
  view: View;
}) {
  return (
    <SettingsSection title={title}>
      <ul className="flex flex-wrap gap-2 py-3">
        {tags.map((tag) => {
          const [cover] = view.postsOf(tag.name);

          return (
            <li key={tag.name}>
              <AppLink
                to={browseHref({ source: view.source, q: tag.name })}
                className={cn(
                  "flex items-center gap-2 rounded-full border bg-card py-1 pr-3 pl-1 text-sm hover:bg-accent",
                  focusRing
                )}
              >
                <span
                  aria-hidden
                  className="size-7 shrink-0 overflow-hidden rounded-full bg-muted"
                >
                  {cover ? (
                    <CoverImage
                      post={cover}
                      sizes="28px"
                    />
                  ) : null}
                </span>
                <span className={categoryText[tag.category]}>{tagLabel(tag.name)}</span>
                <span className="font-mono text-[11px] text-subtle tabular-nums">
                  {postsLabel(tag.posts)}
                </span>
              </AppLink>
            </li>
          );
        })}
      </ul>
    </SettingsSection>
  );
}

/** Themes as small tiles: a still of a Favorite with the name on it, so a theme shows what it looks like in your taste. */
export function ThemeTiles({
  title,
  tags,
  view,
}: {
  title: string;
  tags: readonly TasteAffinity[];
  view: View;
}) {
  return (
    <SettingsSection title={title}>
      <ul className="grid grid-cols-2 gap-2 py-3 sm:grid-cols-3">
        {tags.slice(0, THEME_TILES).map((tag) => (
          <li
            key={tag.name}
            className="aspect-[4/3]"
          >
            <CarouselTile
              tag={tag}
              view={view}
              large={false}
            />
          </li>
        ))}
      </ul>
    </SettingsSection>
  );
}

export function Dislikes({ tags }: { tags: readonly TasteAffinity[] }) {
  return (
    <SettingsSection title={m.taste_dislikes()}>
      <div className="flex flex-col gap-2.5 py-3">
        <p className="text-xs text-muted-foreground">{m.taste_dislikes_hint()}</p>
        <ul className="flex flex-wrap gap-1.5">
          {tags.slice(0, 12).map((tag) => (
            <li
              key={tag.name}
              className="rounded-full border px-2.5 py-0.5 text-xs text-muted-foreground line-through"
            >
              {tagLabel(tag.name)}
            </li>
          ))}
        </ul>
      </div>
    </SettingsSection>
  );
}
