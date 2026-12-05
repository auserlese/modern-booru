import { m } from "~/shared/i18n";
import { cn } from "~/shared/lib/cn";

const chip = (active: boolean) =>
  cn(
    "inline-flex h-7 items-center rounded-full border px-3 text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-9",
    active
      ? "border-transparent bg-primary text-primary-foreground"
      : "text-muted-foreground hover:bg-muted hover:text-foreground"
  );

/** The Sources a Collection draws from, as chips that narrow it to one. Shown only when it draws from several. */
export function SourceFilter({
  sources,
  source,
  onSource,
  sourceNames,
}: {
  sources: readonly string[];
  source: string | null;
  onSource: (source: string | null) => void;
  sourceNames: (id: string) => string;
}) {
  return (
    <div
      role="group"
      aria-label={m.collection_filter_label()}
      className="flex flex-wrap gap-1.5"
    >
      <button
        type="button"
        aria-pressed={source === null}
        className={chip(source === null)}
        onClick={() => {
          onSource(null);
        }}
      >
        {m.collection_filter_all()}
      </button>
      {sources.map((id) => (
        <button
          key={id}
          type="button"
          aria-pressed={source === id}
          className={chip(source === id)}
          onClick={() => {
            onSource(source === id ? null : id);
          }}
        >
          {sourceNames(id)}
        </button>
      ))}
    </div>
  );
}
