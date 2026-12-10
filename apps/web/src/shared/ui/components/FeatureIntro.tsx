import type { IconType } from "react-icons";

import { cn } from "~/shared/lib/cn";

/** The pictures under public/showcase, written by scripts/showcase-shots.mjs at these sizes. */
export type Showcase = "for-you" | "following";

const SHOT = {
  desktop: { width: 900, height: 804 },
  mobile: { width: 390, height: 564 },
} as const;

const srcSet = (showcase: Showcase, shot: keyof typeof SHOT) => {
  const { width } = SHOT[shot];

  return `/showcase/${showcase}-${shot}-${width}.webp ${width}w, /showcase/${showcase}-${shot}-${width * 2}.webp ${width * 2}w`;
};

export type IntroPoint = { icon: IconType; text: string };

/**
 * What a personal page does, for someone who cannot use it yet: the promise, how it works in a few lines, the way
 * in, and a picture of the page in use beside them.
 */
export function FeatureIntro({
  showcase,
  alt,
  title,
  body,
  points,
  children,
}: {
  showcase: Showcase;
  /** Describes what the picture shows; it is the page's example, not decoration. */
  alt: string;
  title: React.ReactNode;
  body: React.ReactNode;
  points?: IntroPoint[];
  /** The actions, and anything said under them. */
  children: React.ReactNode;
}) {
  return (
    <section className="mx-auto grid max-w-[1240px] items-center gap-8 py-4 sm:py-8 xl:grid-cols-[minmax(0,25rem)_minmax(0,1fr)] xl:gap-14 xl:py-10">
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
      <figure
        className={cn(
          "relative w-full max-w-[900px] min-w-0 overflow-hidden rounded-[var(--radius-large)] border border-border-strong bg-background",
          "shadow-[0_30px_70px_-30px_rgb(0_0_0/0.75)]",
          // The feed keeps going past the picture's edge.
          "[mask-image:linear-gradient(to_bottom,black_62%,transparent)]"
        )}
      >
        <picture>
          <source
            media="(max-width: 639px)"
            srcSet={srcSet(showcase, "mobile")}
            sizes="calc(100vw - 2rem)"
            width={SHOT.mobile.width}
            height={SHOT.mobile.height}
          />
          <img
            src={`/showcase/${showcase}-desktop-${SHOT.desktop.width}.webp`}
            srcSet={srcSet(showcase, "desktop")}
            sizes="(min-width: 1280px) 780px, min(900px, calc(100vw - 2rem))"
            width={SHOT.desktop.width}
            height={SHOT.desktop.height}
            alt={alt}
            fetchPriority="high"
            decoding="async"
            draggable={false}
            className="block h-auto w-full select-none"
          />
        </picture>
      </figure>
    </section>
  );
}
