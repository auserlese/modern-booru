import { m } from "~/shared/i18n";
import { cn } from "~/shared/lib/cn";
import { Skeleton } from "~/shared/ui/primitives/skeleton";

/** A section's place while the profile loads: a hairline with its rule, a title, then what it will hold. */
function Block({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        "relative border-t pt-6 before:absolute before:-top-px before:left-0 before:h-0.5 before:w-12 before:bg-muted-foreground/30",
        className
      )}
    >
      <div className="flex h-9 items-start pt-1">
        <Skeleton className="h-5 w-48" />
      </div>
      <div className="py-3">{children}</div>
    </div>
  );
}

/** The widths of the four category labels under the mix bar. */
const LEGEND = [
  { id: "character", width: 64 },
  { id: "artist", width: 56 },
  { id: "copyright", width: 80 },
  { id: "general", width: 64 },
];

/** The tags of "You steer away from", in the widths names come in. */
const DISLIKES = [
  { id: "a", width: 70 },
  { id: "b", width: 110 },
  { id: "c", width: 90 },
  { id: "d", width: 130 },
  { id: "e", width: 80 },
  { id: "f", width: 100 },
];

/** One line of body text: as tall as the text's line box, with a bar of the text's x-height inside it. */
function Line({ width, className }: { width: string; className?: string }) {
  return (
    <div className={cn("flex h-[22.75px] items-center", className)}>
      <Skeleton className={cn("h-3", width)} />
    </div>
  );
}

function Row() {
  return (
    <div className="flex items-center gap-3 py-2.5">
      <Skeleton className="size-11 shrink-0" />
      <div className="flex flex-1 flex-col gap-2">
        <Skeleton className="h-3.5 w-1/3" />
        <Skeleton className="h-2 w-full rounded-full" />
      </div>
    </div>
  );
}

/** The taste page's shape while it loads, so nothing jumps when the profile arrives. */
export function TasteSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      className="flex flex-col gap-12"
    >
      <span className="sr-only">{m.for_you_loading()}</span>
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-2.5">
          <Skeleton className="h-2 w-full rounded-full" />
          <div className="flex h-4 items-center gap-4">
            {LEGEND.map(({ id, width }) => (
              <Skeleton
                key={id}
                className="h-2.5"
                style={{ width }}
              />
            ))}
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          <Line width="w-1/2" />
          <div className="flex flex-col">
            <Line width="w-full" />
            <Line width="w-full" />
            <Line
              width="w-3/4"
              className="lg:hidden"
            />
            <Line
              width="w-full"
              className="sm:hidden"
            />
            <Line
              width="w-1/2"
              className="sm:hidden"
            />
          </div>
        </div>
      </div>
      <Block>
        <div className="flex gap-2 overflow-hidden">
          {Array.from({ length: 6 }, (_, index) => (
            <Skeleton
              key={index}
              className="aspect-[4/5] w-[calc((100%-1rem)/3)] shrink-0 sm:w-[calc((100%-2.5rem)/6)]"
            />
          ))}
        </div>
      </Block>
      <Block>
        <div className="grid items-stretch gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          <Skeleton className="aspect-[4/3]" />
          <div className="flex flex-col divide-y lg:h-full">
            {Array.from({ length: 6 }, (_, index) => (
              <div
                key={index}
                className="flex items-center gap-3 px-2 py-2 lg:min-h-0 lg:flex-1"
              >
                <Skeleton className="size-12 shrink-0" />
                <div className="flex flex-1 flex-col gap-2">
                  <Skeleton className="h-3.5 w-1/3" />
                  <Skeleton className="h-2 w-full rounded-full" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </Block>
      <Block>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Skeleton className="col-span-2 row-span-2 aspect-square" />
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton
              key={index}
              className="aspect-square"
            />
          ))}
        </div>
      </Block>
      <div className="grid gap-x-12 gap-y-12 lg:grid-cols-2">
        {[0, 1].map((column) => (
          <Block key={column}>
            {Array.from({ length: 6 }, (_, index) => (
              <Row key={index} />
            ))}
          </Block>
        ))}
      </div>
      <Block>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {Array.from({ length: 6 }, (_, index) => (
            <Skeleton
              key={index}
              className="aspect-[4/3]"
            />
          ))}
        </div>
      </Block>
      <div className="grid gap-x-12 gap-y-12 lg:grid-cols-2">
        {[0, 1].map((column) => (
          <Block key={column}>
            {Array.from({ length: 6 }, (_, index) => (
              <Row key={index} />
            ))}
          </Block>
        ))}
        <Block className="lg:col-span-2">
          <div className="flex flex-col gap-2.5">
            <Skeleton className="h-3 w-64 max-w-full" />
            <div className="flex flex-wrap gap-1.5">
              {DISLIKES.map(({ id, width }) => (
                <Skeleton
                  key={id}
                  className="h-6 rounded-full"
                  style={{ width }}
                />
              ))}
            </div>
          </div>
        </Block>
      </div>
    </div>
  );
}
