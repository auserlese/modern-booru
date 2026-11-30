import { useId } from "react";

import { sectionTitle } from "./section-title";

/** A titled group of settings rows divided by hairlines. `count` sits at the end of the title line. */
export function SettingsSection({
  title,
  count,
  children,
}: {
  title: string;
  count?: number;
  children: React.ReactNode;
}) {
  const titleId = useId();

  return (
    <section
      aria-labelledby={titleId}
      className="flex flex-col"
    >
      <h2
        id={titleId}
        className={`${sectionTitle} flex items-center justify-between pb-1`}
      >
        {title}
        {count === undefined ? null : <span className="tabular-nums">{count}</span>}
      </h2>
      <div className="divide-y">{children}</div>
    </section>
  );
}
