import { useState } from "react";
import { preload } from "react-dom";

import type { Post, Rendition } from "~/shared/api";
import { cn } from "~/shared/lib/cn";

import { fallbackOf, srcSetOf } from "../model/srcset";

type Props = {
  alt: string;
  /** What to cut: the WebP list, plus an AVIF list for browsers that take it. */
  renditions: readonly Rendition[];
  avif?: readonly Rendition[] | null;
  placeholder: Post["renditions"]["placeholder"];
  sizes: string;
  eager?: boolean;
  /** Above the fold: fetched first, ahead of everything else the page asks for. */
  priority?: boolean;
  className?: string;
  imgClassName?: string;
  /** The detail image: the tile morphs into it (and back) through a view transition. */
  morph?: boolean;
};

/**
 * An image with a blurred stand-in under it. The stand-in is a 24 px Rendition stretched over the box; the
 * real image fades in over it once decoded, so the tile never flashes empty.
 */
export function PostImage({
  alt,
  renditions,
  avif,
  placeholder,
  sizes,
  eager = false,
  priority = false,
  className,
  imgClassName,
  morph = false,
}: Props) {
  // An image is shown as it arrives. Only one the browser is still fetching when React reaches it waits, hidden
  // under the blurred stand-in, to fade in: one that already finished (the server's first screen) stays put.
  const [waiting, setWaiting] = useState(false);
  const fallback = fallbackOf(renditions);

  if (priority) {
    // The page's first images are asked for from the document's head, before the markup that holds them has arrived.
    preload(fallback.url, {
      as: "image",
      imageSrcSet: srcSetOf(renditions),
      imageSizes: sizes,
      fetchPriority: "high",
    });
  }

  return (
    <span
      className={cn("relative block overflow-hidden", className)}
      data-morph-image={morph ? "" : undefined}
    >
      <img
        src={placeholder.url}
        alt=""
        aria-hidden
        draggable={false}
        loading={eager || priority ? undefined : "lazy"}
        className="absolute inset-0 size-full scale-110 object-cover blur-xl"
      />
      <picture>
        {avif && avif.length > 0 ? (
          <source
            type="image/avif"
            srcSet={srcSetOf(avif)}
            sizes={sizes}
          />
        ) : null}
        <img
          ref={(node) => {
            if (node && !node.complete) {
              setWaiting(true);
            }
          }}
          src={fallback.url}
          srcSet={srcSetOf(renditions)}
          sizes={sizes}
          width={fallback.width}
          height={fallback.height}
          alt={alt}
          loading={eager || priority ? "eager" : "lazy"}
          fetchPriority={priority ? "high" : eager ? undefined : "low"}
          decoding="async"
          draggable={false}
          onLoad={() => setWaiting(false)}
          className={cn(
            "relative transition-opacity duration-300 motion-reduce:transition-none",
            waiting ? "opacity-0" : "opacity-100",
            imgClassName
          )}
        />
      </picture>
    </span>
  );
}
