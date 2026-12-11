import { useQuery } from "@tanstack/react-query";

import { PostImage, reverseSearchQuery } from "~/entities/post";
import { type SourceId, parsePostId } from "@unibooru/schemas";
import { DEFAULT_SOURCE } from "~/shared/lib/routes";
import { ApiError, type ReverseMatch } from "~/shared/api";
import { m } from "~/shared/i18n";
import { Spinner } from "~/shared/ui/components/Spinner";

import { matchId } from "../model/match-id";
import { sectionTitle } from "~/shared/ui/components/section-title";

function Row({ match, source }: { match: ReverseMatch; source: SourceId }) {
  const id = matchId(match.url);
  const similarity = m.reverse_similarity({ value: Math.round(match.similarity) });

  return (
    <li>
      <a
        href={match.url}
        target="_blank"
        rel="noreferrer noopener"
        aria-label={m.reverse_open({
          source: match.sourceName,
          similarity: Math.round(match.similarity),
        })}
        className="flex items-center gap-2.5 rounded-xs p-1 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <span className="size-10 shrink-0 overflow-hidden rounded-md bg-muted">
          {match.thumbnail ? (
            <PostImage
              postId={match.thumbnail.url}
              source={source}
              alt=""
              renditions={[match.thumbnail]}
              rating={null}
              sizes="40px"
              className="size-full"
              imgClassName="size-full object-cover"
            />
          ) : null}
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-xs text-foreground">{match.sourceName}</span>
          <span className="flex gap-2 font-mono text-[10.5px] text-subtle">
            {id ? <span>{m.reverse_post_id({ id })}</span> : null}
            {match.width && match.height ? (
              <span>{m.detail_info_size_value({ width: match.width, height: match.height })}</span>
            ) : null}
          </span>
        </span>
        <span className="font-mono text-xs text-tag-character tabular-nums">{similarity}</span>
      </a>
    </li>
  );
}

/** Matches of the image on the providers the server is set up with. Opened on demand: each search costs quota. */
export function ReversePanel({ postId }: { postId: string }) {
  const source = parsePostId(postId)?.source ?? DEFAULT_SOURCE;
  const result = useQuery(reverseSearchQuery(postId, true));
  const unavailable =
    result.error instanceof ApiError && result.error.code === "reverse_search_unavailable";

  return (
    <section
      aria-labelledby="reverse-heading"
      data-testid="reverse-panel"
      className="flex flex-col gap-2 rounded-xs border p-2.5"
    >
      <div className="flex items-baseline justify-between">
        <h3
          id="reverse-heading"
          className={sectionTitle}
        >
          {m.reverse_heading()}
        </h3>
        {result.data && result.data.items.length > 0 ? (
          <span className="font-mono text-[10.5px] text-subtle">
            {m.reverse_found({ count: result.data.items.length })}
          </span>
        ) : null}
      </div>
      {result.isPending ? (
        <Spinner label={m.reverse_loading()} />
      ) : result.isError ? (
        <p
          role="alert"
          className="text-sm text-muted-foreground"
        >
          {unavailable ? m.reverse_unavailable() : m.reverse_failed()}
        </p>
      ) : result.data.items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{m.reverse_none()}</p>
      ) : (
        <ul className="flex flex-col gap-0.5">
          {result.data.items.map((match) => (
            <Row
              key={match.url}
              match={match}
              source={source}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
