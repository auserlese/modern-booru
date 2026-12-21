import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { preload } from "react-dom";

import { ratingAttribute, useMediaLoadFail } from "~/shared/analytics";
import type { Rating, Rendition } from "~/shared/api";
import type { SourceId } from "@unibooru/schemas";
import { cn } from "~/shared/lib/cn";

import { referrerPolicyOf } from "../model/referrer";
import { fallbackOf, srcSetOf } from "../model/srcset";

type Props = {
  alt: string;
  /** Whose image this is: what it settled on is kept across a change of rendition, and dropped for another Post. */
  postId: string;
  /** The Source whose CDN serves the files, which decides the referrer policy. */
  source: SourceId;
  /** The Source's own files, ascending by width. */
  renditions: readonly Rendition[];
  /** A fast intermediate rendition (sample or thumbnail) shown under `<picture>` while it loads. */
  preview?: Rendition | null;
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
 * An image the browser loads from the Source's CDN. The box shows its own background until the image arrives; a
 * fast preview (or previously settled rendition) stays visible while the full rendition fades in over it.
 */
export function PostImage({
  alt,
  postId,
  source,
  renditions,
  preview,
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
  // over the box's background (or the preview), to fade in: one that already finished stays put.
  const [waiting, setWaiting] = useState(false);
  const [settled, setSettled] = useState<{ owner: string; src: string } | null>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const reportFail = useMediaLoadFail();
  const lastSrcKey = useRef<string | null>(null);
  const onLoadRef = useRef(onLoad);
  const fallback = fallbackOf(renditions);
  const webpSrcSet = srcSetOf(renditions);
  const srcKey = `${webpSrcSet}|${sizes}`;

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
      setSettled({ owner: postId, src: node.currentSrc || fallback.url });
      onLoadRef.current?.();
    } else {
      setWaiting(true);
    }
  }, [srcKey, postId, fallback.url]);

  if (priority) {
    // The page's first images are asked for from the document's head, before the markup that holds them has arrived.
    preload(fallback.url, {
      as: "image",
      imageSrcSet: webpSrcSet,
      imageSizes: sizes,
      fetchPriority: "high",
      referrerPolicy: referrerPolicyOf(source),
    });
  }

  const settledSrc = settled?.owner === postId ? settled.src : null;
  const hasMain =
    settledSrc !== null &&
    renditions.some((item) => item.url === settledSrc);

  return (
    <span
      className={cn("relative block overflow-hidden", className)}
      data-morph-image={morph ? "" : undefined}
      {...ratingAttribute(rating)}
    >
      {waiting && settledSrc ? (
        <img
          referrerPolicy={referrerPolicyOf(source)}
          src={settledSrc}
          alt=""
          aria-hidden
          draggable={false}
          className={cn("absolute inset-0 size-full", imgClassName)}
        />
      ) : null}
      {waiting && preview && !hasMain && preview.url !== settledSrc ? (
        <img
          referrerPolicy={referrerPolicyOf(source)}
          src={preview.url}
          alt=""
          aria-hidden
          draggable={false}
          decoding="async"
          fetchPriority={eager ? "high" : undefined}
          onLoad={(event) => {
            setSettled({
              owner: postId,
              src: event.currentTarget.currentSrc || preview.url,
            });
          }}
          className={cn("absolute inset-0 size-full", imgClassName)}
        />
      ) : null}
      <picture>
        <img
          referrerPolicy={referrerPolicyOf(source)}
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
          onError={(event) => {
            reportFail(event.currentTarget.currentSrc || fallback.url, {
              source_id: source,
              media_kind: morph ? "image" : "thumb",
              surface: morph ? "detail" : "tile",
            });
          }}
          onLoad={(event) => {
            setWaiting(false);
            setSettled({
              owner: postId,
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
