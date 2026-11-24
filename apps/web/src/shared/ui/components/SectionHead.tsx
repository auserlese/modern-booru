import type { ReactNode } from "react";

import { cn } from "@/shared/lib/cn";

import { sectionTitle } from "./section-title";

/**
 * The head of a rail section: an uppercase title (with an optional category dot) over a hairline, and on the right
 * a mono note such as a count, or a control.
 */
export function SectionHead({
  id,
  title,
  dot,
  aside,
}: {
  id?: string;
  title: ReactNode;
  /** Background class of a 5px dot before the title. */
  dot?: string;
  aside?: ReactNode;
}) {
  return (
    <div className="mb-1.5 flex items-center justify-between gap-2 border-b pb-1">
      <h3
        id={id}
        className={cn(sectionTitle, "flex items-center gap-1.5")}
      >
        {dot ? (
          <span
            aria-hidden
            className={cn("size-[5px] shrink-0 rounded-full", dot)}
          />
        ) : null}
        {title}
      </h3>
      {aside === undefined ? null : (
        <div className="flex items-center font-mono text-[10.5px] text-subtle">{aside}</div>
      )}
    </div>
  );
}
