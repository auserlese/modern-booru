/** The board a Following tile came from, over its bottom-left corner. */
export function SourceChip({ name }: { name: string }) {
  return (
    <span className="pointer-events-none absolute bottom-2 left-2 rounded-full bg-background/85 px-2 py-0.5 font-mono text-[10px] backdrop-blur">
      {name}
    </span>
  );
}
