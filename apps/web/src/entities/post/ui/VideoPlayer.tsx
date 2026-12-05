import { useQuery } from "@tanstack/react-query";
import { clamp } from "es-toolkit";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  LuMaximize,
  LuMinimize,
  LuPause,
  LuPlay,
  LuRepeat,
  LuVolume2,
  LuVolumeX,
} from "react-icons/lu";

import type { Post } from "~/shared/api";
import { m } from "~/shared/i18n";
import { cn } from "~/shared/lib/cn";
import { formatDuration } from "~/shared/lib/format";
import { videoLoop, videoSound } from "~/shared/storage";
import { Slider } from "~/shared/ui/primitives/slider";
import { Tip } from "~/shared/ui/components/Tip";

import { storyboardQuery } from "../api/storyboard-queries";
import { fallbackOf } from "../model/srcset";
import { previewSource, tileStyle, type PreviewSource } from "../model/storyboard";
import { videoSrc } from "../model/video-src";

const PREVIEW_WIDTH = 168;
const SEEK_STEP_SECONDS = 5;

const buttonClass = cn(
  "inline-flex size-8 items-center justify-center rounded text-white outline-none hover:bg-white/15 focus-visible:ring-2 focus-visible:ring-ring aria-pressed:text-primary"
);

/** An icon button whose label shows as a tooltip and names it for a screen reader. */
function Control({
  label,
  pressed,
  onClick,
  children,
}: {
  label: string;
  pressed?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Tip
      label={label}
      side="top"
      align="center"
    >
      <button
        type="button"
        aria-label={label}
        aria-pressed={pressed}
        onClick={onClick}
        className={buttonClass}
      >
        {children}
      </button>
    </Tip>
  );
}

/** The preview as a second, silent video parked on the second under the pointer. The fallback when no sprite is ready. */
function LiveFrame({ src, at, aspect }: { src: string; at: number; aspect: number }) {
  const video = useRef<HTMLVideoElement>(null);
  const seeking = useRef(false);
  const wanted = useRef(at);

  const seekToWanted = () => {
    const element = video.current;

    if (element && !seeking.current && Math.abs(element.currentTime - wanted.current) > 0.05) {
      seeking.current = true;
      element.currentTime = wanted.current;
    }
  };

  useEffect(() => {
    wanted.current = at;
    seekToWanted();
  });

  return (
    <video
      ref={video}
      src={src}
      muted
      playsInline
      preload="auto"
      width={PREVIEW_WIDTH}
      onSeeked={() => {
        seeking.current = false;
        seekToWanted();
      }}
      className="w-full rounded-md border border-white/30 bg-black object-cover shadow-lg"
      style={{ aspectRatio: aspect }}
    />
  );
}

/** What the scrub preview shows: one tile of the prebuilt sprite when there is one, else the live video. */
function ScrubPreview({
  source,
  at,
  duration,
  x,
}: {
  source: PreviewSource;
  at: number;
  duration: number;
  x: number;
}) {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute bottom-full mb-3 flex -translate-x-1/2 flex-col items-center gap-1"
      style={{ left: x, width: PREVIEW_WIDTH }}
    >
      {source.kind === "sprite" ? (
        <div
          data-testid="scrub-sprite"
          className="rounded-md border border-white/30 bg-black bg-no-repeat shadow-lg"
          style={tileStyle(source.storyboard, at, PREVIEW_WIDTH)}
        />
      ) : (
        <LiveFrame
          src={source.src}
          at={at}
          aspect={source.aspect}
        />
      )}
      <span className="rounded bg-black/80 px-1.5 py-0.5 font-mono text-[11px] text-white">
        {formatDuration(Math.min(at, duration))}
      </span>
    </div>
  );
}

/** The sprite's URL once the browser has it decoded, so the preview never flashes empty. */
function useLoadedImage(url: string | undefined): string | null {
  const [loaded, setLoaded] = useState<string | null>(null);

  useEffect(() => {
    const image = new Image();
    const done = () => {
      if (url) {
        setLoaded(url);
      }
    };

    image.addEventListener("load", done);

    if (url) {
      image.src = url;
    }

    return () => {
      image.removeEventListener("load", done);
    };
  }, [url]);

  return loaded;
}

/**
 * The detail view's video: our own controls instead of the browser's, because only these can show a preview of
 * the frame under the pointer on the seek bar. It loops until the person turns that off, and remembers the choice.
 */
export function VideoPlayer({ post, autoplay = false }: { post: Post; autoplay?: boolean }) {
  const poster = post.renditions.poster ? fallbackOf(post.renditions.poster) : null;
  const loop = useSyncExternalStore(videoLoop.subscribe, videoLoop.read, () => true);
  const frame = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(false);
  const sound = useSyncExternalStore(videoSound.subscribe, videoSound.read, () => ({
    volume: 1,
    muted: false,
  }));
  const silent = sound.muted || sound.volume === 0;
  const [fullscreen, setFullscreen] = useState(false);

  useEffect(() => {
    const sync = () => {
      setFullscreen(document.fullscreenElement === frame.current);
    };

    document.addEventListener("fullscreenchange", sync);

    return () => {
      document.removeEventListener("fullscreenchange", sync);
    };
  }, []);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(post.duration ?? 0);
  const [hover, setHover] = useState<{ fraction: number; x: number } | null>(null);
  const src = videoSrc(post.id);
  const aspect = post.width / post.height;
  const storyboard = useQuery(storyboardQuery(post.id)).data;
  const loadedSprite = useLoadedImage(
    storyboard?.status === "ready" ? storyboard.sprite.url : undefined
  );
  const previewFrom = previewSource(storyboard, loadedSprite, { src, aspect });

  const toggle = () => {
    const element = video.current;

    if (!element) {
      return;
    }

    void (element.paused ? element.play() : Promise.resolve(element.pause()));
  };

  const seekBy = (seconds: number) => {
    const element = video.current;

    if (element) {
      element.currentTime = Math.min(
        Math.max(0, element.currentTime + seconds),
        duration || element.duration
      );
    }
  };

  const fractionAt = (clientX: number) => {
    const rect = bar.current?.getBoundingClientRect();

    return rect && rect.width > 0
      ? {
          fraction: clamp((clientX - rect.left) / rect.width, 0, 1),
          x: Math.min(
            Math.max(clientX - rect.left, PREVIEW_WIDTH / 2),
            rect.width - PREVIEW_WIDTH / 2
          ),
        }
      : null;
  };

  useEffect(() => {
    if (video.current) {
      video.current.volume = sound.volume;
    }
  }, [sound.volume]);

  const progress = duration > 0 ? current / duration : 0;

  return (
    <div
      className="flex size-full min-h-0 min-w-0 items-center justify-center"
      style={{ containerType: "size" }}
    >
      <div
        ref={frame}
        role="group"

            // The browser refuses sound before any interaction (a direct load of the page); the poster and Play stay.
            if (autoplay && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
              event.currentTarget.play().catch(() => undefined);
            }
        aria-label={m.detail_video_label({ id: post.sourceId })}
        className="group/player relative rounded-lg bg-black"
        style={{
          aspectRatio: aspect,
          width: `min(100cqw, calc(100cqh * ${aspect}))`,
        }}
        onKeyDown={(event) => {
          if (event.target instanceof HTMLButtonElement) {
            return;
          }

          if (event.key === " " || event.key === "k") {
            event.preventDefault();
            toggle();
          } else if (!(event.target instanceof HTMLInputElement)) {
            // The seek slider already steps on the arrow keys.
            if (event.key === "ArrowLeft") {
              seekBy(-SEEK_STEP_SECONDS);
            } else if (event.key === "ArrowRight") {
              seekBy(SEEK_STEP_SECONDS);
            }
          }
        }}
      >
        <video
          ref={video}
          src={src}
          poster={poster?.url}
          loop={loop}
          muted={silent}
          preload="metadata"
          playsInline
          tabIndex={0}
          onClick={toggle}
          onPlay={() => {
            setPlaying(true);
          }}
          onPause={() => {
            setPlaying(false);
          }}
          onTimeUpdate={(event) => {
            setCurrent(event.currentTarget.currentTime);
          }}
          onLoadedMetadata={(event) => {
            setDuration(event.currentTarget.duration);
          }}
          className="size-full rounded-lg object-contain outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {m.detail_video_unsupported()}
        </video>
        <div
          className={cn(
            "absolute inset-x-0 bottom-0 flex flex-col gap-1 rounded-b-lg bg-gradient-to-t from-black/80 to-transparent px-3 pt-8 pb-2 transition-opacity",
            playing &&
              "opacity-0 group-focus-within/player:opacity-100 group-hover/player:opacity-100"
          )}
        >
          <div
            ref={bar}
            className="relative flex h-4 items-center"
            onPointerMove={(event) => {
              setHover(fractionAt(event.clientX));
            }}
            onPointerLeave={() => {
              setHover(null);
            }}
          >
            <div className="relative h-1 w-full rounded-full bg-white/30 group-hover/player:h-1.5">
              <div
                className="absolute inset-y-0 left-0 rounded-full bg-primary"
                style={{ width: `${progress * 100}%` }}
              />
              {hover ? (
                <div
                  className="absolute inset-y-0 left-0 rounded-full bg-white/40"
                  style={{ width: `${hover.fraction * 100}%` }}
                />
              ) : null}
            </div>
            <input
              type="range"
              min={0}
              max={duration || 0}
              step="any"
              value={current}
              aria-label={m.detail_video_seek()}
              aria-valuetext={`${formatDuration(current)} / ${formatDuration(duration)}`}
              onChange={(event) => {
                const element = video.current;

                if (element) {
                  element.currentTime = Number(event.target.value);
                }
              }}
              className="absolute inset-0 size-full cursor-pointer opacity-0"
            />
            {hover && duration > 0 ? (
              <ScrubPreview
                source={previewFrom}
                at={hover.fraction * duration}
                duration={duration}
                x={hover.x}
              />
            ) : null}
          </div>
          <div className="flex items-center gap-1">
            <Control
              label={playing ? m.detail_video_pause() : m.detail_video_play()}
              onClick={toggle}
            >
              {playing ? <LuPause size={16} /> : <LuPlay size={16} />}
            </Control>
            <span className="px-1 font-mono text-xs text-white tabular-nums">
              {formatDuration(current)} / {formatDuration(duration)}
            </span>
            <span className="flex-1" />
            <div className="group/volume relative flex items-center">
              <div className="absolute bottom-full left-1/2 hidden -translate-x-1/2 pb-2 group-has-[:focus-visible]/volume:block group-hover/volume:block">
                <div className="flex h-28 w-8 items-center justify-center rounded-md border border-white/20 bg-black/85 py-3 backdrop-blur">
                  <Slider
                    orientation="vertical"
                    min={0}
                    max={1}
                    step={0.02}
                    value={silent ? 0 : sound.volume}
                    aria-label={m.detail_video_volume()}
                    onValueChange={(volume) => {
                      videoSound.write({ volume, muted: volume === 0 });
                    }}
                    className="h-full w-4"
                  />
                </div>
              </div>
              <button
                type="button"
                aria-label={silent ? m.detail_video_unmute() : m.detail_video_mute()}
                aria-pressed={silent}
                onClick={() => {
                  videoSound.write({
                    volume: sound.volume === 0 ? 1 : sound.volume,
                    muted: !silent,
                  });
                }}
                className={buttonClass}
              >
                {silent ? <LuVolumeX size={16} /> : <LuVolume2 size={16} />}
              </button>
            </div>
            <Control
              label={loop ? m.detail_video_loop_on() : m.detail_video_loop_off()}
              pressed={loop}
              onClick={() => {
                videoLoop.write(!loop);
              }}
            >
              <LuRepeat size={16} />
            </Control>
            <Control
              label={m.detail_video_fullscreen()}
              onClick={() => {
                if (document.fullscreenElement) {
                  void document.exitFullscreen();
                } else {
                  void frame.current?.requestFullscreen();
                }
              }}
            >
              {fullscreen ? <LuMinimize size={16} /> : <LuMaximize size={16} />}
            </Control>
          </div>
        </div>
      </div>
    </div>
  );
}
