import type { ReactNode } from "react";

function Icon({
  children,
  size = 14,
  strokeWidth = 1.3,
}: {
  children: ReactNode;
  size?: number;
  strokeWidth?: number;
}) {
  return (
    <svg
      viewBox="0 0 16 16"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {children}
    </svg>
  );
}

export const HeartIcon = ({ filled }: { filled: boolean }) => (
  <Icon>
    <path
      d="M8 13s-5-3.2-5-7a2.8 2.8 0 0 1 5-1.7A2.8 2.8 0 0 1 13 6c0 3.8-5 7-5 7z"
      fill={filled ? "currentColor" : "none"}
    />
  </Icon>
);

export const BookmarkIcon = ({ filled = false }: { filled?: boolean }) => (
  <Icon>
    <path
      d="M4 2h8v12l-4-3-4 3V2z"
      fill={filled ? "currentColor" : "none"}
    />
  </Icon>
);

export const VoteIcon = ({ down }: { down: boolean }) => (
  <Icon
    size={12}
    strokeWidth={1.4}
  >
    <path d={down ? "m3 6 5 5 5-5" : "m3 10 5-5 5 5"} />
  </Icon>
);

export const DownloadIcon = () => (
  <Icon>
    <path d="M8 2v9M4 7l4 4 4-4M2 14h12" />
  </Icon>
);

export const ShareIcon = () => (
  <Icon>
    <circle
      cx="4"
      cy="8"
      r="2"
    />
    <circle
      cx="12"
      cy="4"
      r="2"
    />
    <circle
      cx="12"
      cy="12"
      r="2"
    />
    <path d="m5.8 7 4.4-2.2M5.8 9l4.4 2.2" />
  </Icon>
);

export const CheckIcon = () => (
  <Icon strokeWidth={1.4}>
    <path d="m3 8.5 3.2 3.2L13 5" />
  </Icon>
);

export const LayersIcon = () => (
  <Icon strokeWidth={1.2}>
    <path d="M8 2 2 5l6 3 6-3-6-3zM2 11l6 3 6-3M2 8l6 3 6-3" />
  </Icon>
);

export const ScanIcon = () => (
  <Icon>
    <path d="M2 5V3a1 1 0 0 1 1-1h2M11 2h2a1 1 0 0 1 1 1v2M14 11v2a1 1 0 0 1-1 1h-2M5 14H3a1 1 0 0 1-1-1v-2" />
    <circle
      cx="7.5"
      cy="7.5"
      r="2.25"
      strokeWidth={1.2}
    />
    <path
      d="m9.2 9.2 1.8 1.8"
      strokeWidth={1.2}
    />
  </Icon>
);

export const BanIcon = () => (
  <Icon>
    <circle
      cx="8"
      cy="8"
      r="5.75"
    />
    <path d="m4 12 8-8" />
  </Icon>
);

export const SearchIcon = () => (
  <Icon>
    <circle
      cx="7"
      cy="7"
      r="5"
    />
    <path d="m11 11 3 3" />
  </Icon>
);

export const PlusIcon = () => (
  <Icon strokeWidth={1.4}>
    <path d="M8 3v10M3 8h10" />
  </Icon>
);

export const MinusIcon = () => (
  <Icon strokeWidth={1.4}>
    <path d="M3 8h10" />
  </Icon>
);

export const CloseIcon = () => (
  <Icon strokeWidth={1.4}>
    <path d="m4 4 8 8M12 4l-8 8" />
  </Icon>
);

export const ChevronIcon = ({ dir }: { dir: "left" | "right" }) => (
  <Icon strokeWidth={1.4}>
    <path d={dir === "left" ? "m10 3-4 5 4 5" : "m6 3 4 5-4 5"} />
  </Icon>
);

type Sized = { size?: number };

export const PanelIcon = ({ size }: Sized) => (
  <Icon size={size}>
    <rect
      x="1.75"
      y="2.75"
      width="12.5"
      height="10.5"
      rx="2"
    />
    <path d="M6 3v10M3.5 5.5h1M3.5 7.5h1M3.5 9.5h1" />
  </Icon>
);

export const GridIcon = ({ size }: Sized) => (
  <Icon
    size={size}
    strokeWidth={1.2}
  >
    <rect
      x="2"
      y="2"
      width="5"
      height="5"
    />
    <rect
      x="9"
      y="2"
      width="5"
      height="5"
    />
    <rect
      x="2"
      y="9"
      width="5"
      height="5"
    />
    <rect
      x="9"
      y="9"
      width="5"
      height="5"
    />
  </Icon>
);

export const MasonryIcon = ({ size }: Sized) => (
  <Icon
    size={size}
    strokeWidth={1.2}
  >
    <rect
      x="2"
      y="2"
      width="5"
      height="8"
    />
    <rect
      x="9"
      y="2"
      width="5"
      height="5"
    />
    <rect
      x="2"
      y="12"
      width="5"
      height="2"
    />
    <rect
      x="9"
      y="9"
      width="5"
      height="5"
    />
  </Icon>
);

export const FeatureIcon = ({ size }: Sized) => (
  <Icon
    size={size}
    strokeWidth={1.2}
  >
    <rect
      x="2"
      y="2"
      width="8"
      height="8"
    />
    <rect
      x="12"
      y="2"
      width="2"
      height="2"
    />
    <rect
      x="12"
      y="6"
      width="2"
      height="2"
    />
    <rect
      x="2"
      y="12"
      width="2"
      height="2"
    />
    <rect
      x="6"
      y="12"
      width="2"
      height="2"
    />
    <rect
      x="10"
      y="12"
      width="2"
      height="2"
    />
  </Icon>
);

export const ListIcon = ({ size }: Sized) => (
  <Icon size={size}>
    <path d="M3 4h10M3 8h10M3 12h10" />
  </Icon>
);

export const StarIcon = ({ size }: Sized) => (
  <Icon
    size={size}
    strokeWidth={1.2}
  >
    <path d="M8 2l1.9 3.9 4.3.6-3.1 3 .7 4.2L8 11.8 4.2 13.7 5 9.5 1.8 6.5l4.3-.6L8 2z" />
  </Icon>
);

export const TagIcon = ({ size }: Sized) => (
  <Icon size={size}>
    <path d="M8 2H3v5l7 7 5-5-7-7z" />
    <circle
      cx="5.5"
      cy="4.5"
      r=".8"
      fill="currentColor"
    />
  </Icon>
);

export const SlidersIcon = ({ size }: Sized) => (
  <Icon size={size}>
    <path d="M3 4h7M13 4h0M3 8h3M9 8h4M3 12h7M13 12h0" />
    <circle
      cx="11"
      cy="4"
      r="1.5"
    />
    <circle
      cx="7"
      cy="8"
      r="1.5"
    />
    <circle
      cx="11"
      cy="12"
      r="1.5"
    />
  </Icon>
);

export const ChevronDownIcon = ({ size }: Sized) => (
  <Icon
    size={size}
    strokeWidth={1.4}
  >
    <path d="m4 6 4 4 4-4" />
  </Icon>
);

export const UpIcon = ({ size }: Sized) => (
  <Icon
    size={size}
    strokeWidth={1.4}
  >
    <path d="m3 10 5-5 5 5" />
  </Icon>
);

export const PlayIcon = ({ size }: Sized) => (
  <Icon size={size}>
    <path
      d="M5 3.5v9l7-4.5-7-4.5z"
      fill="currentColor"
    />
  </Icon>
);

export const LoopIcon = ({ size }: Sized) => (
  <Icon size={size}>
    <path d="M3 7V6a2 2 0 0 1 2-2h7M10 2l2 2-2 2M13 9v1a2 2 0 0 1-2 2H4M6 14l-2-2 2-2" />
  </Icon>
);
