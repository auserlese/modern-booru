import { lazy, Suspense, useState, useSyncExternalStore } from "react";

import { ratingAttribute } from "~/shared/analytics";
import type { Post, PostTile } from "~/shared/api";
import { m } from "~/shared/i18n";

import { previewOf } from "../model/srcset";
import { videoSrc } from "../model/video-src";
import { PostImage } from "./PostImage";
// The detail view's player is large and a grid never shows one.
const VideoPlayer = lazy(() =>
  import("./VideoPlayer").then((module) => ({ default: module.VideoPlayer }))
);

const DETAIL_SIZES = "(min-width: 1024px) calc(100vw - 408px), 100vw";
const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

function subscribeReducedMotion(notify: () => void) {
  const query = matchMedia(REDUCED_MOTION);

  query.addEventListener("change", notify);

  return () => query.removeEventListener("change", notify);
}

const prefersReducedMotion = () => matchMedia(REDUCED_MOTION).matches;

/** A gif starts moving unless the person asked their system for less motion. Either way a button flips it. */
function AnimatedGif({ post }: { post: Post }) {
  const reduced = useSyncExternalStore(subscribeReducedMotion, prefersReducedMotion, () => false);
  const [choice, setChoice] = useState<boolean | null>(null);
  const playing = choice ?? !reduced;
  const { display, poster, displayAvif, placeholder } = post.renditions;

  return (
    <div className="relative flex min-h-0 max-w-full flex-col items-center gap-2">
      <PostImage
        alt={m.post_alt({ id: post.sourceId })}
        renditions={playing || !poster ? display : poster}
        avif={playing ? displayAvif : null}
        placeholder={placeholder}
        rating={post.rating}
        sizes={DETAIL_SIZES}
        eager
        className="min-h-0 rounded-lg"
        imgClassName="max-h-full max-w-full object-contain"
      />
      <button
        type="button"
        aria-pressed={playing}
        onClick={() => setChoice(!playing)}
        className="rounded-md border bg-background/80 px-2 py-1 font-mono text-xs backdrop-blur outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
      >
        {playing ? m.detail_gif_pause() : m.detail_gif_play()}
      </button>
    </div>
  );
}

/**
 * One Post's media in the detail view: it plays a gif and streams a video.
 */
export function PostMedia({ post, autoplay = false }: { post: Post; autoplay?: boolean }) {
  const { display, displayAvif, placeholder } = post.renditions;

  if (post.kind === "video" && post.video) {
    return (
      <Suspense fallback={null}>
        <VideoPlayer post={post} autoplay={autoplay} />
      </Suspense>
    );
  }

  if (post.kind === "gif") {
    return <AnimatedGif post={post} />;
  }

  return (
    <PostImage
      alt={m.post_alt({ id: post.sourceId })}
      renditions={display}
      avif={displayAvif}
      preview={previewOf(post)}
      placeholder={placeholder}
      rating={post.rating}
      sizes={DETAIL_SIZES}
      eager
      className="min-h-0 rounded-lg"
      imgClassName="max-h-full max-w-full object-contain"
    />
  );
}

/** A gif's moving rendition: a card carries it as `animated`, a whole Post as its `display`. */
function animatedOf({ kind, renditions }: PostTile | Post) {
  if ("display" in renditions) {
    return kind === "gif" ? renditions.display : null;
  }

  return renditions.animated;
}

/**
 * A grid tile's media. It always shows a still (gifs and videos included); a Preference may let a gif move and a
 * video play while the pointer is over the tile.
 */
export function GridMedia({
  post,
  sizes,
  animate = false,
  priority = false,
}: {
  post: PostTile | Post;
  /** The tile is on the first screen. */
  priority?: boolean;
  /** The `sizes` attribute for the tile. */
  sizes?: string;
  /** A gif tile shows its moving rendition while this is true. */
  animate?: boolean;
}) {
  const { thumb, placeholder } = post.renditions;

  return (
    <>
      <PostImage
        alt={m.post_alt({ id: post.sourceId })}
        renditions={(animate ? animatedOf(post) : null) ?? thumb}
        placeholder={placeholder}
        rating={post.rating}
        sizes={sizes ?? "200px"}
        priority={priority}
        className="size-full"
        imgClassName="size-full object-cover"
      />
      {animate && post.kind === "video" && post.video ? (
        <video
          src={videoSrc(post.id)}
          autoPlay
          muted
          loop
          playsInline
          aria-hidden
          tabIndex={-1}
          {...ratingAttribute(post.rating)}
          className="pointer-events-none absolute inset-0 size-full object-cover"
        />
      ) : null}
    </>
  );
}
