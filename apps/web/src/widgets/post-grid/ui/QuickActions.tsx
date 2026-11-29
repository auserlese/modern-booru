import { addTerm, parse, serialize, tagTerm } from "@unibooru/query";
import { useNavigate } from "react-router";
import { LuArrowUp, LuDownload, LuHeart, LuTag } from "react-icons/lu";

import { QuickButton, downloadHref } from "~/entities/post";
import { useVote } from "~/entities/post-action";
import type { Post, VoteValue } from "~/shared/api";
import { m } from "~/shared/i18n";
import { tagLabel } from "~/shared/lib/format";
import { type BrowseParams, browseHref } from "~/shared/lib/routes";

/**
 * The four glass buttons of a tile's hover overlay. The heart always works (Favorites are ours first). Like
 * needs an Account and a Source that takes votes, and says which is missing. Filter adds the artist to the search.
 */
export function QuickActions({
  post,
  search,
  sourceName,
  favorite,
  onToggleFavorite,
  canVote,
  canAct,
  vote,
}: {
  post: Post;
  search: BrowseParams;
  sourceName: string;
  favorite: boolean;
  onToggleFavorite: () => void;
  /** Whether the Source takes votes at all. */
  canVote: boolean;
  /** An Account (it keeps the vote even where the Source cannot take it) or a key for a Source that takes votes. */
  canAct: boolean;
  vote: VoteValue;
}) {
  const navigate = useNavigate();
  const castVote = useVote(post.id);
  const artist = post.tags.find((tag) => tag.category === "artist")?.name;
  const whyNoVote = canAct
    ? undefined
    : !canVote
      ? m.capability_unsupported({ source: sourceName })
      : m.vote_need_login();

  return (
    <>
      <QuickButton
        label={m.quick_favorite()}
        pressed={favorite}
        onClick={onToggleFavorite}
      >
        <LuHeart size={16} fill={favorite ? "currentColor" : "none"} />
      </QuickButton>
      <QuickButton
        label={m.quick_upvote()}
        pressed={whyNoVote === undefined ? vote === 1 : undefined}
        why={whyNoVote}
        onClick={() => {
          castVote.mutate(vote === 1 ? 0 : 1);
        }}
      >
        <LuArrowUp size={14} />
      </QuickButton>
      <QuickButton
        label={artist ? m.quick_filter_artist({ artist: tagLabel(artist) }) : m.quick_no_artist()}
        why={artist ? undefined : m.quick_no_artist()}
        onClick={() => {
          if (artist) {
            const q = search.raw
              ? `${search.q} ${artist}`.trim()
              : serialize(addTerm(parse(search.q).query, tagTerm(artist)));

            void navigate(browseHref({ ...search, q }));
          }
        }}
      >
        <LuTag size={14} />
      </QuickButton>
      <QuickButton
        label={m.action_download()}
        href={downloadHref(post.id)}
      >
        <LuDownload />
      </QuickButton>
    </>
  );
}
