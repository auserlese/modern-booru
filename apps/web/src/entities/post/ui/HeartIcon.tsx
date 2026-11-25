import { LuHeart } from "react-icons/lu";

export function HeartIcon({
  filled,
  className = "size-4",
}: {
  filled: boolean;
  className?: string;
}) {
  return (
    <LuHeart
      className={className}
      fill={filled ? "currentColor" : "none"}
      aria-hidden
    />
  );
}
