import { useRef, useState } from "react";
import type { IconType } from "react-icons";
import { LuHeart, LuMessageSquare, LuThumbsUp } from "react-icons/lu";

import type { Capability, SourceInfo } from "~/shared/api";
import { m } from "~/shared/i18n";
import { Tooltip, TooltipContent, TooltipTrigger } from "~/shared/ui/primitives/tooltip";

/** What a key lets someone do on a Source from here: the writes. Reading capabilities need no key. */
const ABILITIES: { capability: Capability; icon: IconType; label: () => string }[] = [
  { capability: "favorite", icon: LuHeart, label: m.capability_favorite },
  { capability: "vote", icon: LuThumbsUp, label: m.capability_vote },
  { capability: "comment", icon: LuMessageSquare, label: m.capability_comment },
];

/**
 * One slot of the strip. Hover and keyboard focus open the tooltip as everywhere else; a tap does too, since a touch
 * screen has no hover and the slot would otherwise say nothing.
 */
function Ability({
  icon: Icon,
  name,
  allowed,
}: {
  icon: IconType;
  name: string;
  allowed: boolean;
}) {
  const [open, setOpen] = useState(false);
  const tapped = useRef(false);

  return (
    <Tooltip
      open={open}
      onOpenChange={(next, details) => {
        // A tap on a touch screen emulates a hover that ends at once; keep the tooltip until focus leaves.
        if (!next && tapped.current && details.reason === "trigger-hover") {
          return;
        }

        setOpen(next);
      }}
    >
      <TooltipTrigger
        render={
          <button
            type="button"
            onClick={() => {
              if (window.matchMedia("(pointer: coarse)").matches) {
                tapped.current = true;
                setOpen(true);
              }
            }}
            onBlur={() => {
              tapped.current = false;
              setOpen(false);
            }}
            className={`inline-flex size-6 items-center justify-center rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:size-8 ${allowed ? "text-foreground" : "text-subtle opacity-40"}`}
          />
        }
      >
        <Icon
          aria-hidden
          className="size-4"
        />
        <span className="sr-only">{name.replace("\n", ": ")}</span>
      </TooltipTrigger>
      <TooltipContent
        side="top"
        align="center"
        sideOffset={8}
        className="max-w-64 text-left whitespace-pre-line"
      >
        {name}
      </TooltipContent>
    </Tooltip>
  );
}

/**
 * The write abilities as a fixed three-slot strip, the same on every Sources row: an icon at full strength where
 * the Source allows it, faded where it does not. The slots never move, so a column of rows reads as a matrix and
 * a Source that cannot do something looks different at a glance (Gelbooru and Safebooru fade all three). Each slot
 * is named by its tooltip, which says why when the slot is faded.
 */
export function KeyAbilities({ source }: { source: SourceInfo }) {
  return (
    <ul
      role="list"
      className="flex items-center"
    >
      {ABILITIES.map(({ capability, icon, label }) => {
        const allowed = source.capabilities.includes(capability);

        return (
          <li key={capability}>
            <Ability
              icon={icon}
              allowed={allowed}
              name={
                allowed
                  ? label()
                  : `${label()}\n${m.capability_unsupported({ source: source.name })}`
              }
            />
          </li>
        );
      })}
    </ul>
  );
}
