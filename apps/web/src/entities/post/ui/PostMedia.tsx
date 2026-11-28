import { useState, useSyncExternalStore } from "react";

import type { Post } from "~/shared/api";
import { m } from "~/shared/i18n";

import { videoSrc } from "../model/video-src";
import { PostImage } from "./PostImage";
import { VideoPlayer } from "./VideoPlayer";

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
 * One Post's media for the grid or the detail view. The grid always shows a still (gifs and videos
 * included, a Preference may later let a gif move on hover); the detail view plays a gif and streams a video.
 */
export function PostMedia({
  post,
  variant,
  sizes,
  animate = false,
}: {
  post: Post;
  variant: "grid" | "detail";
  /** The `sizes` attribute for the grid tile. The detail view knows its own. */
  sizes?: string;
  /** Grid only: a gif tile shows its moving rendition while this is true. */
  animate?: boolean;
}) {
  const { thumb, display, displayAvif, placeholder } = post.renditions;

  if (variant === "grid") {
    return (
      <>
        <PostImage
          alt={m.post_alt({ id: post.sourceId })}
          renditions={animate && post.kind === "gif" ? display : thumb}
          placeholder={placeholder}
          sizes={sizes ?? "200px"}
          className="size-full"
          imgClassName="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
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
            className="pointer-events-none absolute inset-0 size-full object-cover"
          />
        ) : null}
      </>
    );
  }

  if (post.kind === "video" && post.video) {
    return <VideoPlayer post={post} />;
  }

  if (post.kind === "gif") {
    return <AnimatedGif post={post} />;
  }

  return (
    <PostImage
      alt={m.post_alt({ id: post.sourceId })}
      renditions={display}
      avif={displayAvif}
      placeholder={placeholder}
      sizes={DETAIL_SIZES}
      eager
      className="min-h-0 rounded-lg"
      imgClassName="max-h-full max-w-full object-contain"
    />
  );
}
