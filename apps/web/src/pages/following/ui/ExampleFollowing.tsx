import { PostThumb } from "~/entities/post";
import type { Post, SourceId } from "~/shared/api";
import { m } from "~/shared/i18n";

import { SourceChip } from "./SourceChip";

/** How many of the example's tiles are marked new, as if they arrived since the last visit. */
const UNSEEN = 4;

const WAITING = 6;

/** The Following page drawn from example Posts, with the same tiles, badges and board labels the real one uses. */
export function ExampleFollowing({
  posts,
  sourceName,
}: {
  posts: readonly Post[] | null;
  sourceName: (id: SourceId) => string;
}) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <p className="text-lg font-medium">{m.following_title()}</p>
        {posts ? (
          <span className="font-mono text-xs text-muted-foreground">
            {m.following_head_new({ count: Math.min(UNSEEN, posts.length) })}
          </span>
        ) : null}
      </div>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {posts
          ? posts.map((post, index) => (
              <li
                key={post.id}
                className="aspect-square min-w-0"
              >
                <PostThumb
                  post={post}
                  search={{ source: post.source, q: "", raw: false }}
                  tileWidth={240}
                  isNew={index < UNSEEN}
                  corner={<SourceChip name={sourceName(post.source)} />}
                />
              </li>
            ))
          : Array.from({ length: WAITING }, (_, index) => (
              <li
                // oxlint-disable-next-line react/no-array-index-key -- fixed stand-ins, never reordered
                key={index}
                className="aspect-square rounded-[7px] bg-muted motion-safe:animate-pulse"
              />
            ))}
      </ul>
    </div>
  );
}
