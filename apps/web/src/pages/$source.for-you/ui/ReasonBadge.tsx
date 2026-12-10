import { m } from "~/shared/i18n";
import { tagLabel } from "~/shared/lib/format";

import type { PickReason } from "../model/example-feed";

/** The tags a pick was chosen for, or that it is there to explore, over the tile's bottom-left corner. */
export function ReasonBadge({ reason }: { reason: PickReason }) {
  return (
    <span
      title={
        reason.explore
          ? m.for_you_explore()
          : m.for_you_because({ tags: reason.because.map(tagLabel).join(", ") })
      }
      className="pointer-events-none absolute bottom-2 left-2 max-w-[calc(100%-1rem)] truncate rounded-full bg-background/85 px-2 py-0.5 text-[11px] backdrop-blur"
    >
      {reason.explore ? m.for_you_explore() : reason.because.map(tagLabel).join(" · ")}
    </span>
  );
}
