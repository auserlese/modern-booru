import type { SourceId } from "@/shared/api";

/** One hue per Source, so the mark is a quick way to tell them apart. */
const HUES: Record<SourceId, number> = {
  danbooru: 145,
  gelbooru: 240,
  e621: 255,
  yandere: 330,
  safebooru: 200,
  konachan: 30,
};

/** `compact` is the round 20 px mark of the top bar's Source switch. */
export function SourceMark({
  id,
  name,
  compact = false,
}: {
  id: SourceId;
  name: string;
  compact?: boolean;
}) {
  return (
    <span
      aria-hidden
      className={
        compact
          ? "inline-flex size-5 shrink-0 items-center justify-center rounded-full font-mono text-[10px] font-bold text-white"
          : "inline-flex size-7 shrink-0 items-center justify-center rounded-md font-mono text-xs font-semibold text-white"
      }
      style={{ backgroundColor: `oklch(0.52 0.13 ${HUES[id]})` }}
    >
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}
