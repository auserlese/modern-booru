import { useId } from "react";

import { LuInfo } from "react-icons/lu";

import { Popover, PopoverContent, PopoverTrigger } from "~/shared/ui/primitives/popover";

import { sectionTitle } from "./section-title";

/** A titled group of settings rows divided by hairlines. `count` sits at the end of the title line. */
export function SettingsSection({
  title,
  count,
  info,
  children,
}: {
  title: string;
  count?: number;
  /** An explanation behind an info button after the title. */
  info?: { label: string; body: string };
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
        <span className="flex items-center gap-1.5">
          {title}
          {info ? (
            <Popover>
              <PopoverTrigger
                aria-label={info.label}
                className="-m-1.5 flex size-8 items-center justify-center rounded-full text-subtle outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 data-[popup-open]:text-foreground pointer-fine:size-6 pointer-fine:m-0"
              >
                <LuInfo size={13} />
              </PopoverTrigger>
              <PopoverContent
                align="start"
                className="w-72 text-xs leading-relaxed font-sans tracking-normal text-popover-foreground normal-case"
              >
                {info.body}
              </PopoverContent>
            </Popover>
          ) : null}
        </span>
        {count === undefined ? null : <span className="tabular-nums">{count}</span>}
      </h2>
      <div className="divide-y">{children}</div>
    </section>
  );
}
