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

export function SourceMark({ id, name }: { id: SourceId; name: string }) {
  return (
    <span
      aria-hidden
      className="inline-flex size-7 shrink-0 items-center justify-center rounded-md font-mono text-xs font-semibold text-white"
      style={{ backgroundColor: `oklch(0.52 0.13 ${HUES[id]})` }}
    >
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}
