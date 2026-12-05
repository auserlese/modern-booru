import { LuPlay, LuRepeat } from "react-icons/lu";

import type { Post, PostTile } from "~/shared/api";
import { m } from "~/shared/i18n";
import { cn } from "~/shared/lib/cn";
import { formatDuration } from "~/shared/lib/format";

/** Says a Post is a video or a gif, in the corner of its still. Images carry no mark. `compact` is the bare icon, for small stills. */
export function KindMark({
  post,
  compact = false,
  className,
}: {
  post: Pick<Post | PostTile, "kind" | "duration">;
  compact?: boolean;
  className?: string;
}) {
  if (post.kind === "image") {
    return null;
  }

  const video = post.kind === "video";
  const label = video ? m.post_kind_video() : m.post_kind_gif();

  return (
    <span
      title={label}
      className={cn(
        "pointer-events-none absolute top-1.5 left-1.5 z-[2] inline-flex items-center gap-1 rounded-[3px] bg-black/76 font-mono text-[10px] backdrop-blur-[4px]",
        compact ? "p-[3px]" : "px-[7px] py-[3px]",
        video ? "text-[#ff8a8a]" : "text-[#7fdcb0]",
        className
      )}
    >
      {video ? <LuPlay size={10} /> : <LuRepeat size={10} />}
      {compact ? (
        <span className="sr-only">{label}</span>
      ) : video && post.duration !== null ? (
        formatDuration(post.duration)
      ) : (
        label
      )}
    </span>
  );
}
