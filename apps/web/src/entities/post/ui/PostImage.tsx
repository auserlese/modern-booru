import { useState } from "react";

import type { Post, Rendition } from "@/shared/api";
import { cn } from "@/shared/lib/cn";

import { fallbackOf, srcSetOf } from "../model/srcset";

type Props = {
  alt: string;
  /** What to cut: the WebP list, plus an AVIF list for browsers that take it. */
  renditions: readonly Rendition[];
  avif?: readonly Rendition[] | null;
  placeholder: Post["renditions"]["placeholder"];
  sizes: string;
  eager?: boolean;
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
  className,
  imgClassName,
  morph = false,
}: Props) {
  const [loaded, setLoaded] = useState(false);
  const fallback = fallbackOf(renditions);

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
            // A cached image can finish before React attaches onLoad.
            if (node?.complete && node.naturalWidth > 0) {
              setLoaded(true);
            }
          }}
          src={fallback.url}
          srcSet={srcSetOf(renditions)}
          sizes={sizes}
          width={fallback.width}
          height={fallback.height}
          alt={alt}
          loading={eager ? "eager" : "lazy"}
          decoding="async"
          draggable={false}
          onLoad={() => setLoaded(true)}
          className={cn(
            "relative transition-opacity duration-300 motion-reduce:transition-none",
            loaded ? "opacity-100" : "opacity-0",
            imgClassName
          )}
        />
      </picture>
    </span>
  );
}
