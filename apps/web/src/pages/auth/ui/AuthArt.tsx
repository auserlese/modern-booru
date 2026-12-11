import { useQuery } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";

import { PostImage, showcaseQuery } from "~/entities/post";
import type { Post } from "~/shared/api";
import { m } from "~/shared/i18n";
import { tagLabel } from "~/shared/lib/format";
import { DEFAULT_SOURCE } from "~/shared/lib/routes";

import { featuredOf, fillSlots, SLOT_RATIOS } from "../model/mosaic";

/** The design hides the art at 820px and below, so nothing is fetched there. */
const WIDE = "(min-width: 821px)";

const subscribeWide = (notify: () => void) => {
  const query = matchMedia(WIDE);

  query.addEventListener("change", notify);

  return () => query.removeEventListener("change", notify);
};

const isWide = () => matchMedia(WIDE).matches;

function Mosaic({ posts }: { posts: readonly Post[] }) {
  const slots = fillSlots(posts).map((post, index) => ({
    key: `slot-${String(index)}`,
    ratio: SLOT_RATIOS[index] ?? 1,
    post,
  }));

  return (
    <div className="absolute -inset-x-10 -inset-y-[60px] -rotate-6 scale-[1.08] columns-[150px] gap-2 opacity-60">
      {slots.map(({ key, ratio, post }) => {
        return (
          <div
            key={key}
            style={{ aspectRatio: `1 / ${ratio}` }}
            className="mb-2 break-inside-avoid overflow-hidden rounded-[6px] bg-muted motion-safe:data-[empty]:animate-pulse"
            data-empty={post ? undefined : ""}
          >
            {post ? (
              <PostImage
                postId={post.id}
                source={post.source}
                alt=""
                renditions={post.renditions.thumb}
                rating={post.rating}
                sizes="180px"
                className="size-full"
                imgClassName="size-full object-cover"
              />
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

/**
 * The left panel: a masonry of safe posts behind a fade, with the brand and the featured post's credit at the foot.
 * It is decoration, so assistive technology and the keyboard skip it, and a failed or slow request leaves the
 * placeholders and the brand in place.
 */
export function AuthArt() {
  const wide = useSyncExternalStore(subscribeWide, isWide, () => false);
  const { data } = useQuery({ ...showcaseQuery(DEFAULT_SOURCE), enabled: wide });
  const featured = data ? featuredOf(data) : undefined;
  const artist = featured?.tags.find((tag) => tag.category === "artist")?.name;

  return (
    <div
      aria-hidden
      inert
      className="relative hidden overflow-hidden bg-[#05050a] min-[821px]:block"
    >
      {wide ? <Mosaic posts={data ?? []} /> : null}
      <div className="absolute inset-0 bg-[linear-gradient(0deg,rgba(5,5,10,.9)_0%,transparent_35%),linear-gradient(90deg,transparent_40%,var(--background)_100%)]" />
      <div className="absolute right-8 bottom-7 left-8 flex items-end justify-between gap-3 text-[#e8e6e0]">
        <div className="flex items-center gap-2.5 text-[17px] font-semibold tracking-[0.02em] lowercase">
          <span className="size-5 shrink-0 rounded-full border border-border-strong bg-[radial-gradient(circle_at_35%_35%,var(--foreground)_0%,var(--foreground)_35%,transparent_40%),conic-gradient(from_220deg,var(--primary),var(--secondary),var(--primary))]" />
          {m.app_name()}
        </div>
        {featured ? (
          <div className="font-mono text-[11px] text-[rgba(232,230,224,.55)]">
            {artist ? `#${featured.sourceId} · ${tagLabel(artist)}` : `#${featured.sourceId}`}
          </div>
        ) : null}
      </div>
    </div>
  );
}
