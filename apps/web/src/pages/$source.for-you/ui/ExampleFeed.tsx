import { PostThumb } from "~/entities/post";
import { m } from "~/shared/i18n";

import type { ExampleFeed as Feed } from "../model/example-feed";
import { Leanings } from "./Leanings";
import { ReasonBadge } from "./ReasonBadge";

/** Height over width of the stand-ins while the Posts load, so the frame has a masonry before it has art. */
const WAITING = [1.4, 0.7, 1.2, 1, 0.6, 1.5, 0.8, 1.3, 1];

const ratioOf = (width: number, height: number) =>
  Math.min(Math.max(height / width, 0.56), 1.8);

/** The For You page drawn from an example feed, with the same tiles, badges and chips the real one uses. */
export function ExampleFeed({ feed, sourceName }: { feed: Feed | null; sourceName: string }) {
  return (
    <div>
      <div className="mb-4 flex flex-col gap-1">
        <p className="text-[22px] leading-[1.2] font-semibold tracking-[-0.01em] text-foreground">
          {m.for_you_title()}
        </p>
        {feed ? (
          <p className="text-[12.5px] text-subtle">
            <span className="font-mono text-muted-foreground">{feed.picks.length}</span>{" "}
            {m.for_you_on_source({ source: sourceName })}
          </p>
        ) : null}
      </div>
      {feed ? <Leanings likes={feed.likes} /> : null}
      <div className="columns-2 gap-2.5 sm:columns-3">
        {feed
          ? feed.picks.map(({ post, reason }) => (
              <div
                key={post.id}
                style={{ aspectRatio: `1 / ${ratioOf(post.width, post.height)}` }}
                className="mb-2.5 break-inside-avoid"
              >
                <PostThumb
                  post={post}
                  search={{ source: post.source, q: "", raw: false }}
                  tileWidth={300}
                  corner={<ReasonBadge reason={reason} />}
                />
              </div>
            ))
          : WAITING.map((ratio, index) => (
              <div
                // oxlint-disable-next-line react/no-array-index-key -- fixed stand-ins, never reordered
                key={index}
                style={{ aspectRatio: `1 / ${ratio}` }}
                className="mb-2.5 break-inside-avoid rounded-[7px] bg-muted motion-safe:animate-pulse"
              />
            ))}
      </div>
    </div>
  );
}
