import { useId } from "react";
import { sectionTitle } from "~/shared/ui/components/section-title";

/** A titled part of the user panel, with its count on the title line. */
export function Block({
  title,
  count,
  aside,
  children,
}: {
  title: string;
  count?: number;
  aside?: React.ReactNode;
  children: React.ReactNode;
}) {
  const id = useId();

  return (
    <section
      aria-labelledby={id}
      className="flex flex-col"
    >
      <div className="flex items-center justify-between gap-3 border-b pb-1.5">
        <h3
          id={id}
          className={`${sectionTitle} flex items-center gap-2`}
        >
          {title}
          {count === undefined ? null : <span className="tabular-nums">{count}</span>}
        </h3>
        {aside}
      </div>
      {children}
    </section>
  );
}
