/** A round button for a tile's corner: hidden until the tile is hovered or focused, unless it is pressed. */
export function TileButton({
  label,
  pressed,
  onClick,
  children,
}: {
  label: string;
  pressed?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      aria-label={label}
      title={label}
      onClick={onClick}
      className="absolute top-2 right-2 inline-flex size-8 items-center justify-center rounded-full bg-background/80 text-foreground opacity-0 outline-none backdrop-blur transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring aria-pressed:text-primary aria-pressed:opacity-100"
    >
      {children}
    </button>
  );
}
