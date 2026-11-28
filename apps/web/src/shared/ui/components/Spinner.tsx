import { Spinner as SpinnerIcon } from "~/shared/ui/primitives/spinner";

/** A centered spinner with a visible note. The icon carries the name a screen reader announces. */
export function Spinner({ label }: { label: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-6 text-muted-foreground">
      <SpinnerIcon aria-label={label} />
      <span aria-hidden>{label}</span>
    </div>
  );
}
