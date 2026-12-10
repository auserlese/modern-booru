import { m } from "~/shared/i18n";
import { tagLabel } from "~/shared/lib/format";

type Named = { name: string };

const NONE: readonly Named[] = [];

/** The tags a taste leans toward and away from, over the feed. */
export function Leanings({
  likes,
  dislikes = NONE,
}: {
  likes: readonly Named[];
  dislikes?: readonly Named[];
}) {
  const groups = [
    { label: m.for_you_likes_label(), tags: likes.slice(0, 8), tone: "text-foreground" },
    {
      label: m.for_you_dislikes_label(),
      tags: dislikes.slice(0, 5),
      tone: "text-subtle line-through",
    },
  ].filter((group) => group.tags.length > 0);

  return groups.length === 0 ? null : (
    <div
      data-testid="taste"
      className="mb-4 flex flex-col gap-1.5 text-xs"
    >
      {groups.map((group) => (
        <p
          key={group.label}
          className="flex flex-wrap items-center gap-x-2 gap-y-1"
        >
          <span className="text-muted-foreground">{group.label}</span>
          {group.tags.map((tag) => (
            <span
              key={tag.name}
              className={`rounded-full border px-2 py-0.5 ${group.tone}`}
            >
              {tagLabel(tag.name)}
            </span>
          ))}
        </p>
      ))}
    </div>
  );
}
