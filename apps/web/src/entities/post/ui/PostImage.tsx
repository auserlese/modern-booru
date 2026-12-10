import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { preload } from "react-dom";

import { ratingAttribute } from "~/shared/analytics";
import type { Post, Rating, Rendition } from "~/shared/api";
import { cn } from "~/shared/lib/cn";

import { fallbackOf, srcSetOf } from "../model/srcset";

type Props = {
  alt: string;
  /** What to cut: the WebP list, plus an AVIF list for browsers that take it. */
  renditions: readonly Rendition[];
  avif?: readonly Rendition[] | null;
  /** A fast intermediate rendition (sample or thumbnail) shown under `<picture>` while it loads. */
  preview?: Rendition | null;
  placeholder: Post["renditions"]["placeholder"];
  /** Null when the data carries none. Session replay records only "g" media. */
  rating: Rating | null;
  sizes: string;
  eager?: boolean;
  /** Above the fold: fetched first, ahead of everything else the page asks for. */
  priority?: boolean;
  className?: string;
  imgClassName?: string;
  /** The detail image: the tile morphs into it (and back) through a view transition. */
  morph?: boolean;
  /** Called once the target `<picture>` image is ready (from cache or after loading). */
  onLoad?: () => void;
};

/**
 * An image with a blurred stand-in under it. The stand-in is a 24 px Rendition stretched over the box; a fast
 * preview (or previously settled rendition) stays visible while the full rendition fades in over it once decoded.
 */
export function PostImage({
  alt,
  renditions,
  avif,
  preview,
  placeholder,
  rating,
  sizes,
  eager = false,
  priority = false,
  className,
  imgClassName,
  morph = false,
  onLoad,
}: Props) {
  // An image is shown as it arrives. Only one the browser is still fetching when React reaches it waits, hidden
  // under the blurred stand-in (or preview), to fade in: one that already finished stays put.
  const [waiting, setWaiting] = useState(false);
  const [settled, setSettled] = useState<{ owner: string; src: string } | null>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const lastSrcKey = useRef<string | null>(null);
  const onLoadRef = useRef(onLoad);
  const fallback = fallbackOf(renditions);
  const webpSrcSet = srcSetOf(renditions);
  const avifSrcSet = avif && avif.length > 0 ? srcSetOf(avif) : null;
  const srcKey = `${webpSrcSet}|${avifSrcSet ?? ""}|${sizes}`;

  useEffect(() => {
    onLoadRef.current = onLoad;
  }, [onLoad]);

  useLayoutEffect(() => {
    const node = imgRef.current;

    if (!node || lastSrcKey.current === srcKey) {
      return;
    }

    lastSrcKey.current = srcKey;

    if (node.complete && node.naturalWidth > 0) {
      setWaiting(false);
      setSettled({ owner: placeholder.url, src: node.currentSrc || fallback.url });
      onLoadRef.current?.();
    } else {
      setWaiting(true);
    }
  }, [srcKey, placeholder.url, fallback.url]);

  if (priority) {
    // The page's first images are asked for from the document's head, before the markup that holds them has arrived.
    preload(fallback.url, {
      as: "image",
      imageSrcSet: webpSrcSet,
      imageSizes: sizes,
      fetchPriority: "high",
    });
  }

  const settledSrc = settled?.owner === placeholder.url ? settled.src : null;
  const hasMain =
    settledSrc !== null &&
    (renditions.some((item) => item.url === settledSrc) ||
      (avif?.some((item) => item.url === settledSrc) ?? false));

  return (
    <span
      className={cn("relative block overflow-hidden", className)}
      data-morph-image={morph ? "" : undefined}
      {...ratingAttribute(rating)}
    >
      <img
        src={placeholder.url}
        alt=""
        aria-hidden
        draggable={false}
        loading={eager || priority ? undefined : "lazy"}
        className="absolute inset-0 size-full scale-110 object-cover blur-xl"
      />
      {waiting && settledSrc ? (
        <img
          src={settledSrc}
          alt=""
          aria-hidden
          draggable={false}
          className={cn("absolute inset-0 size-full", imgClassName)}
        />
      ) : null}
      {waiting && preview && !hasMain && preview.url !== settledSrc ? (
        <img
          src={preview.url}
          alt=""
          aria-hidden
          draggable={false}
          decoding="async"
          fetchPriority={eager ? "high" : undefined}
          onLoad={(event) => {
            setSettled({
              owner: placeholder.url,
              src: event.currentTarget.currentSrc || preview.url,
            });
          }}
          className={cn("absolute inset-0 size-full", imgClassName)}
        />
      ) : null}
      <picture>
        {avif && avif.length > 0 ? (
          <source
            type="image/avif"
            srcSet={avifSrcSet ?? undefined}
            sizes={sizes}
          />
        ) : null}
        <img
          ref={imgRef}
          src={fallback.url}
          srcSet={webpSrcSet}
          sizes={sizes}
          width={fallback.width}
          height={fallback.height}
          alt={alt}
          loading={eager || priority ? "eager" : "lazy"}
          fetchPriority={priority ? "high" : preview ? "low" : eager ? undefined : "low"}
          decoding="async"
          draggable={false}
          onLoad={(event) => {
            setWaiting(false);
            setSettled({
              owner: placeholder.url,
              src: event.currentTarget.currentSrc || fallback.url,
            });
            onLoadRef.current?.();
          }}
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
