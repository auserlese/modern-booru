import type { IconType } from "react-icons";

import { cn } from "~/shared/lib/cn";

export type IntroPoint = { icon: IconType; text: string };

/**
 * What a personal page does, for someone who cannot use it yet: the promise, how it works in a few lines, the way
 * in, and the page itself in use beside them.
 */
export function FeatureIntro({
  title,
  body,
  points,
  children,
  example,
  exampleLabel,
  credit,
}: {
  title: React.ReactNode;
  body: React.ReactNode;
  points?: IntroPoint[];
  /** The actions, and anything said under them. */
  children: React.ReactNode;
  /** The page as it looks in use. It is shown, not used: nothing in it can be focused or clicked. */
  example: React.ReactNode;
  /** What the example shows, for those who cannot see it. */
  exampleLabel: string;
  /** Who made what the example shows. */
  credit?: React.ReactNode;
}) {
  return (
    <section className="mx-auto grid w-full max-w-[1240px] items-center gap-8 py-4 sm:py-8 xl:grid-cols-[minmax(0,25rem)_minmax(0,1fr)] xl:gap-14 xl:py-10">
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-3">
          <h1 className="text-[clamp(1.75rem,1.35rem+1.6vw,2.5rem)] leading-[1.08] font-semibold tracking-[-0.025em] text-balance text-foreground">
            {title}
          </h1>
          <p className="max-w-[46ch] text-[15px] leading-relaxed text-pretty text-muted-foreground">
            {body}
          </p>
        </div>
        {points && points.length > 0 ? (
          <ul className="flex flex-col gap-2.5 text-[13.5px] text-foreground/90">
            {points.map(({ icon: Icon, text }) => (
              <li
                key={text}
                className="flex items-start gap-2.5"
              >
                <Icon
                  aria-hidden
                  className="mt-[3px] size-3.5 shrink-0 text-primary"
                />
                <span className="text-pretty">{text}</span>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="flex flex-col gap-3">{children}</div>
      </div>
      <figure className="flex min-w-0 flex-col gap-2.5">
        <div
          role="img"
          aria-label={exampleLabel}
          className={cn(
            "relative h-[520px] overflow-hidden rounded-[var(--radius-large)] border border-border-strong bg-background sm:h-[600px] xl:h-[680px]",
            "shadow-[0_30px_70px_-30px_rgb(0_0_0/0.75)]",
            // The feed keeps going past the frame's edge.
            "[mask-image:linear-gradient(to_bottom,black_62%,transparent)]"
          )}
        >
          <div
            inert
            aria-hidden
            className="p-4 select-none sm:p-5"
          >
            {example}
          </div>
        </div>
        {credit ? (
          <figcaption className="px-1 text-[12px] leading-relaxed text-subtle">{credit}</figcaption>
        ) : null}
      </figure>
    </section>
  );
}
