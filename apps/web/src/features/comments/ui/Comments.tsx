import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";

import { Avatar } from "@/entities/account";
import { credentialsQuery } from "@/entities/credential";
import { commentsKey, commentsQuery, createComment } from "@/entities/post-action";
import type { SourceInfo } from "@/shared/api";
import { m } from "@/shared/i18n";
import { useNearViewport } from "@/shared/lib/use-near-viewport";
import { EmptyState } from "@/shared/ui/components/EmptyState";
import { describeError } from "@/shared/ui/components/describe-error";
import { SectionHead } from "@/shared/ui/components/SectionHead";
import { Spinner } from "@/shared/ui/components/Spinner";
import { Button } from "@/shared/ui/primitives/button";
import { Textarea } from "@/shared/ui/primitives/textarea";
import { Tip } from "@/shared/ui/components/Tip";

const timeText = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleDateString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
      })
    : "";

/**
 * A Post's comments as its Source shows them, and a box to add one. A comment is not saved here: it goes
 * straight to the Source with the reader's own key, and what the Source answers (its limits, its rules) is shown as is.
 */
export function Comments({ postId, source }: { postId: string; source: SourceInfo }) {
  const client = useQueryClient();
  const canRead = source.capabilities.includes("comment_read");
  const canPost = source.capabilities.includes("comment");
  // Comments sit at the end of the sidebar: they are asked for when the reader is about to get there.
  const { ref, near } = useNearViewport<HTMLElement>();
  const comments = useQuery(commentsQuery(postId, canRead && near));
  const credentials = useQuery(credentialsQuery);
  const hasKey = credentials.data?.items.some((item) => item.source === source.id) ?? false;
  const [body, setBody] = useState("");
  const fieldId = useId();
  const send = useMutation({
    mutationFn: () => createComment(postId, body.trim()),
    onSuccess: async () => {
      setBody("");
      await client.invalidateQueries({ queryKey: commentsKey });
    },
  });
  const blocked = !canPost
    ? m.comments_unsupported_post({ source: source.name })
    : !hasKey
      ? m.comments_need_key({ source: source.name })
      : null;

  return (
    <section
      ref={ref}
      className="flex flex-col"
    >
      <SectionHead
        title={m.comments_heading()}
        aside={canRead && comments.data ? comments.data.items.length : undefined}
      />
      {!canRead ? (
        <p className="text-sm text-muted-foreground">
          {m.comments_unsupported({ source: source.name })}
        </p>
      ) : comments.isPending ? (
        <Spinner label={m.comments_loading()} />
      ) : comments.isError ? (
        <p
          role="alert"
          className="text-sm text-destructive"
        >
          {m.comments_failed()}
        </p>
      ) : comments.data.items.length === 0 ? (
        <EmptyState
          compact
          title={m.comments_empty()}
        />
      ) : (
        <ul className="flex flex-col gap-3.5">
          {comments.data.items.map((comment) => (
            <li
              key={comment.id}
              className="flex gap-2.5"
            >
              <Avatar
                name={comment.author ?? "?"}
                className="size-7 text-xs"
              />
              <div className="min-w-0 flex-1">
                <p className="flex items-baseline gap-2 text-[12.5px]">
                  <span className="font-medium text-foreground">
                    {comment.author ?? m.comments_unknown_author()}
                  </span>
                  <span className="font-mono text-[10.5px] text-subtle">
                    {timeText(comment.createdAt)}
                  </span>
                  {comment.score === null ? null : (
                    <span
                      aria-label={m.comments_score({ score: comment.score })}
                      className="ml-auto font-mono text-[10.5px] text-subtle"
                    >
                      {comment.score > 0 ? `+${comment.score}` : comment.score}
                    </span>
                  )}
                </p>
                <p className="mt-[3px] text-[13px] leading-normal break-words whitespace-pre-wrap text-muted-foreground">
                  {comment.body}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}

      <form
        className="mt-3.5 flex flex-col gap-2 border-t pt-3"
        onSubmit={(event) => {
          event.preventDefault();
          send.mutate();
        }}
      >
        <label
          htmlFor={fieldId}
          className="sr-only"
        >
          {m.comments_label()}
        </label>
        <span title={blocked ?? undefined}>
          <Textarea
            id={fieldId}
            value={body}
            onChange={(event) => {
              setBody(event.target.value);
            }}
            rows={3}
            placeholder={m.comments_placeholder()}
            maxLength={2000}
            disabled={blocked !== null}
            aria-describedby={blocked !== null ? `${fieldId}-why` : undefined}
            className="min-h-[60px] resize-y text-[13px]"
          />
        </span>
        {blocked === null ? (
          <p className="text-xs text-muted-foreground">
            {m.comments_sent_direct({ source: source.name })}
          </p>
        ) : null}
        {send.isError ? (
          <p
            role="alert"
            className="text-xs text-destructive"
          >
            {describeError(send.error, source.name)}
          </p>
        ) : null}
        <Tip label={blocked}>
          <span className="w-fit">
            <Button
              type="submit"
              size="sm"
              disabled={blocked !== null || send.isPending || body.trim() === ""}
              aria-describedby={blocked !== null ? `${fieldId}-why` : undefined}
            >
              {send.isPending ? m.comments_posting() : m.comments_post()}
            </Button>
            {blocked !== null ? (
              <span
                id={`${fieldId}-why`}
                className="sr-only"
              >
                {blocked}
              </span>
            ) : null}
          </span>
        </Tip>
      </form>
    </section>
  );
}
