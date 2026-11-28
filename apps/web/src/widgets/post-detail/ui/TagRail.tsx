import { LuBan } from "react-icons/lu";
import { useAccount } from "~/entities/account";
import { tagTarget } from "~/entities/follow";
import { categoryDot, categoryOrder, TagChip, tagCardButton, tagCardDanger } from "~/entities/tag";
import { useBlacklist } from "~/features/blacklist";
import { FollowButton } from "~/features/follow-button";
import type { SourceId, Tag, TagCategory } from "~/shared/api";
import { m } from "~/shared/i18n";
import { cn } from "~/shared/lib/cn";
import { SectionHead } from "~/shared/ui/components/SectionHead";
import { Tip } from "~/shared/ui/components/Tip";
import { Button } from "~/shared/ui/primitives/button";

const groupTitle: Record<TagCategory, () => string> = {
  artist: m.detail_group_artist,
  character: m.detail_group_character,
  copyright: m.detail_group_copyright,
  general: m.detail_group_general,
  meta: m.detail_group_meta,
};

/** Blacklists or un-blacklists one tag, for the Source of the post it is shown on. */
function BlacklistTagButton({ source, tag }: { source: SourceId; tag: Tag }) {
  const blacklist = useBlacklist();
  const term = tag.name.toLowerCase();
  const { account } = useAccount();
  const row = blacklist.rows.find((candidate) => candidate.term === term);

  const label = row ? m.tag_card_blacklisted() : m.tag_card_blacklist();

  return (
    <Tip
      label={account ? label : m.tag_card_blacklist_login()}
      align="center"
    >
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-pressed={account ? row !== undefined : undefined}
        aria-disabled={account === null}
        aria-label={label}
        onClick={() => {
          if (!account) {
            return;
          }

          void (row ? blacklist.remove(row) : blacklist.add(tag.name, source)).catch(
            () => undefined
          );
        }}
        className={cn(tagCardButton, tagCardDanger)}
      >
        <LuBan />
      </Button>
    </Tip>
  );
}

/**
 * The tags of a Post in one group per category. A lone artist is followed from the group's head; every tag has
 * Follow in its hover card.
 */
export function TagRail({
  source,
  sourceName,
  tags,
}: {
  source: SourceId;
  sourceName: string;
  tags: readonly Tag[];
}) {
  const followOf = (tag: Tag, variant?: "ctx" | "card") => (
    <FollowButton
      target={tagTarget(source, tag.name)}
      sourceName={sourceName}
      variant={variant}
    />
  );

  return (
    <>
      {categoryOrder.map((category) => {
        const inCategory = tags.filter((tag) => tag.category === category);
        const [only] = inCategory;

        if (!only) {
          return null;
        }

        return (
          <section key={category}>
            <SectionHead
              title={groupTitle[category]()}
              dot={categoryDot[category]}
              aside={
                category === "artist" && inCategory.length === 1
                  ? followOf(only, "ctx")
                  : inCategory.length
              }
            />
            <ul className="flex flex-wrap gap-1">
              {inCategory.map((tag) => (
                <li
                  key={tag.name}
                  className="max-w-full"
                >
                  <TagChip
                    source={source}
                    tag={tag}
                    cardActions={
                      <>
                        {followOf(tag, "card")}
                        <BlacklistTagButton
                          source={source}
                          tag={tag}
                        />
                      </>
                    }
                  />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}
