import {
  LuArrowUp,
  LuBan,
  LuBookmark,
  LuCheck,
  LuChevronDown,
  LuChevronLeft,
  LuChevronRight,
  LuDownload,
  LuEye,
  LuEyeOff,
  LuHeart,
  LuLayers,
  LuLayoutDashboard,
  LuLayoutGrid,
  LuLayoutPanelTop,
  LuList,
  LuMaximize,
  LuMinimize,
  LuMinus,
  LuPanelLeft,
  LuPause,
  LuPlay,
  LuPlus,
  LuRepeat,
  LuScanSearch,
  LuSearch,
  LuShare2,
  LuSlidersHorizontal,
  LuStar,
  LuTag,
  LuThumbsDown,
  LuThumbsUp,
  LuVolume2,
  LuVolumeX,
  LuX,
} from "react-icons/lu";

/**
 * The app's icons, all from Lucide through react-icons. A new icon is a new name here that points at a Lucide
 * export, never a hand-drawn path. Each one is 14px unless the caller gives a size.
 */
type Sized = { size?: number };

const DEFAULT_SIZE = 14;

export const HeartIcon = ({ filled, size = DEFAULT_SIZE }: { filled: boolean } & Sized) => (
  <LuHeart
    size={size}
    fill={filled ? "currentColor" : "none"}
    aria-hidden
  />
);

export const BookmarkIcon = ({
  filled = false,
  size = DEFAULT_SIZE,
}: { filled?: boolean } & Sized) => (
  <LuBookmark
    size={size}
    fill={filled ? "currentColor" : "none"}
    aria-hidden
  />
);

export const VoteIcon = ({ down, size = DEFAULT_SIZE }: { down: boolean } & Sized) =>
  down ? (
    <LuThumbsDown
      size={size}
      aria-hidden
    />
  ) : (
    <LuThumbsUp
      size={size}
      aria-hidden
    />
  );

export const ChevronIcon = ({ dir, size = DEFAULT_SIZE }: { dir: "left" | "right" } & Sized) =>
  dir === "left" ? (
    <LuChevronLeft
      size={size}
      aria-hidden
    />
  ) : (
    <LuChevronRight
      size={size}
      aria-hidden
    />
  );

export const EyeIcon = ({ off, size = 16 }: { off: boolean } & Sized) =>
  off ? (
    <LuEyeOff
      size={size}
      aria-hidden
    />
  ) : (
    <LuEye
      size={size}
      aria-hidden
    />
  );

export const VolumeIcon = ({ muted, size = 16 }: { muted: boolean } & Sized) =>
  muted ? (
    <LuVolumeX
      size={size}
      aria-hidden
    />
  ) : (
    <LuVolume2
      size={size}
      aria-hidden
    />
  );

export const FullscreenIcon = ({ on, size = 16 }: { on: boolean } & Sized) =>
  on ? (
    <LuMinimize
      size={size}
      aria-hidden
    />
  ) : (
    <LuMaximize
      size={size}
      aria-hidden
    />
  );

export const PlayPauseIcon = ({ playing, size = 16 }: { playing: boolean } & Sized) =>
  playing ? (
    <LuPause
      size={size}
      aria-hidden
    />
  ) : (
    <LuPlay
      size={size}
      aria-hidden
    />
  );

export const DownloadIcon = ({ size = DEFAULT_SIZE }: Sized) => (
  <LuDownload
    size={size}
    aria-hidden
  />
);

export const ShareIcon = ({ size = DEFAULT_SIZE }: Sized) => (
  <LuShare2
    size={size}
    aria-hidden
  />
);

export const CheckIcon = ({ size = DEFAULT_SIZE }: Sized) => (
  <LuCheck
    size={size}
    aria-hidden
  />
);

export const LayersIcon = ({ size = DEFAULT_SIZE }: Sized) => (
  <LuLayers
    size={size}
    aria-hidden
  />
);

export const ScanIcon = ({ size = DEFAULT_SIZE }: Sized) => (
  <LuScanSearch
    size={size}
    aria-hidden
  />
);

export const BanIcon = ({ size = DEFAULT_SIZE }: Sized) => (
  <LuBan
    size={size}
    aria-hidden
  />
);

export const SearchIcon = ({ size = DEFAULT_SIZE }: Sized) => (
  <LuSearch
    size={size}
    aria-hidden
  />
);

export const PlusIcon = ({ size = DEFAULT_SIZE }: Sized) => (
  <LuPlus
    size={size}
    aria-hidden
  />
);

export const MinusIcon = ({ size = DEFAULT_SIZE }: Sized) => (
  <LuMinus
    size={size}
    aria-hidden
  />
);

export const CloseIcon = ({ size = DEFAULT_SIZE }: Sized) => (
  <LuX
    size={size}
    aria-hidden
  />
);

export const PanelIcon = ({ size = DEFAULT_SIZE }: Sized) => (
  <LuPanelLeft
    size={size}
    aria-hidden
  />
);

export const GridIcon = ({ size = DEFAULT_SIZE }: Sized) => (
  <LuLayoutGrid
    size={size}
    aria-hidden
  />
);

export const MasonryIcon = ({ size = DEFAULT_SIZE }: Sized) => (
  <LuLayoutDashboard
    size={size}
    aria-hidden
  />
);

export const FeatureIcon = ({ size = DEFAULT_SIZE }: Sized) => (
  <LuLayoutPanelTop
    size={size}
    aria-hidden
  />
);

export const ListIcon = ({ size = DEFAULT_SIZE }: Sized) => (
  <LuList
    size={size}
    aria-hidden
  />
);

export const StarIcon = ({ size = DEFAULT_SIZE }: Sized) => (
  <LuStar
    size={size}
    aria-hidden
  />
);

export const TagIcon = ({ size = DEFAULT_SIZE }: Sized) => (
  <LuTag
    size={size}
    aria-hidden
  />
);

export const SlidersIcon = ({ size = DEFAULT_SIZE }: Sized) => (
  <LuSlidersHorizontal
    size={size}
    aria-hidden
  />
);

export const ChevronDownIcon = ({ size = DEFAULT_SIZE }: Sized) => (
  <LuChevronDown
    size={size}
    aria-hidden
  />
);

export const UpIcon = ({ size = DEFAULT_SIZE }: Sized) => (
  <LuArrowUp
    size={size}
    aria-hidden
  />
);

export const PlayIcon = ({ size = DEFAULT_SIZE }: Sized) => (
  <LuPlay
    size={size}
    aria-hidden
  />
);

export const LoopIcon = ({ size = DEFAULT_SIZE }: Sized) => (
  <LuRepeat
    size={size}
    aria-hidden
  />
);
