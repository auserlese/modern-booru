import type { Note, Post } from "~/shared/api";
import { m } from "~/shared/i18n";
import { formatCompact, formatDate, tagLabel } from "~/shared/lib/format";
import { browseHref } from "~/shared/lib/routes";
import { SectionHead } from "~/shared/ui/components/SectionHead";

import { postCredits, postTitle } from "../model/post-title";
import { AppLink } from "~/shared/ui/components/app-link";

const ratingLabel = { g: m.rating_g, s: m.rating_s, q: m.rating_q, e: m.rating_e };
const kindLabel = {
  image: m.detail_type_image,
  gif: m.detail_type_gif,
  video: m.detail_type_video,
};

/** The title and, under it, who made the Post and what it is from. */
export function TitleBlock({ post }: { post: Post }) {
  const { artists, series } = postCredits(post);
  const tagLink = (name: string, className: string) => (
    <AppLink
      key={name}
      to={browseHref({ source: post.source, q: name })}
      className={className}
    >
      {tagLabel(name)}
    </AppLink>
  );

  return (
    <div>
      <h2 className="mb-1.5 text-[17px] font-semibold">
        {postTitle(post) ?? m.detail_title_fallback({ id: post.sourceId })}
      </h2>
      {artists.length > 0 || series ? (
        <p className="flex flex-wrap items-center gap-x-1.5 text-[13px] text-muted-foreground">
          {artists.length > 0 ? <span>{m.detail_by()}</span> : null}
          {artists.map((name, index) => (
            <span key={name}>
              {tagLink(name, "text-tag-artist hover:underline")}
              {index < artists.length - 1 ? <span>,</span> : null}
            </span>
          ))}
          {artists.length > 0 && series ? <span aria-hidden>·</span> : null}
          {series ? tagLink(series, "text-tag-copyright hover:underline") : null}
        </p>
      ) : null}
    </div>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div className="border-r px-1 text-center last:border-r-0">
      <span className="block font-mono text-[15px] text-foreground">{value}</span>
      <span className="mt-0.5 block text-[10px] tracking-[0.08em] text-subtle uppercase">
        {label}
      </span>
    </div>
  );
}

/** Score, favorites, notes and width in four cells. A figure the Source does not give reads as a dash. */
export function StatsStrip({
  post,
  notes,
}: {
  post: Post;
  /** Null when the Source has no notes. */
  notes: readonly Note[] | null;
}) {
  const dash = "–";

  return (
    <div className="grid grid-cols-4 rounded-xs border py-2.5">
      <Stat
        value={formatCompact(post.score)}
        label={m.detail_stats_score()}
      />
      <Stat
        value={post.favCount === null ? dash : formatCompact(post.favCount)}
        label={m.detail_stats_faves()}
      />
      <Stat
        value={notes === null ? dash : String(notes.length)}
        label={m.detail_stats_notes()}
      />
      <Stat
        value={m.detail_stats_width_value({ value: (post.width / 1000).toFixed(1) })}
        label={m.detail_stats_width()}
      />
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <>
      <dt className="self-center text-[10.5px] tracking-[0.08em] text-subtle uppercase">{label}</dt>
      <dd className="m-0 min-w-0 font-mono text-muted-foreground">{children}</dd>
    </>
  );
}

const linkClass = "block truncate text-primary hover:underline";

export function DetailsList({ post, sourceName }: { post: Post; sourceName: string }) {
  return (
    <section>
      <SectionHead title={m.detail_info_heading()} />
      <dl className="grid grid-cols-[80px_1fr] gap-x-2.5 gap-y-1 text-[12.5px]">
        <Row label={m.detail_info_id()}>
          <a
            href={post.pageUrl}
            target="_blank"
            rel="noreferrer noopener"
            title={m.detail_open_id({ source: sourceName })}
            className={linkClass}
          >
            {post.sourceId}
          </a>
        </Row>
        <Row label={m.detail_info_posted()}>{formatDate(post.createdAt)}</Row>
        <Row label={m.detail_info_size()}>
          {m.detail_info_size_value({ width: post.width, height: post.height })}
        </Row>
        <Row label={m.detail_info_type()}>{kindLabel[post.kind]()}</Row>
        <Row label={m.detail_info_rating()}>{ratingLabel[post.rating]()}</Row>
        <Row label={m.detail_info_source()}>
          {post.originUrl ? (
            <a
              href={post.originUrl}
              target="_blank"
              rel="noreferrer noopener"
              title={m.detail_open_origin()}
              className={linkClass}
            >
              {post.originUrl.replace(/^https?:\/\//, "")}
            </a>
          ) : (
            <span className="block truncate">{sourceName}</span>
          )}
        </Row>
      </dl>
    </section>
  );
}
