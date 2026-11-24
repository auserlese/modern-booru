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

export const BookmarkIcon = () => (
  <Icon>
    <path d="M4 2h8v12l-4-3-4 3V2z" />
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
      r="4.5"
    />
    <path d="m10.5 10.5 3 3" />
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
