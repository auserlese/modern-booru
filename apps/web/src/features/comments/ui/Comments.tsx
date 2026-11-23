import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";

import { Avatar } from "@/entities/account";
import { credentialsQuery } from "@/entities/credential";
import { commentsKey, commentsQuery, createComment } from "@/entities/post-action";
import type { SourceInfo } from "@/shared/api";
import { m } from "@/shared/i18n";
import { describeError } from "@/shared/ui/components/describe-error";
import { Spinner } from "@/shared/ui/components/Spinner";
import { Button } from "@/shared/ui/primitives/button";

const timeText = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : "";

/**
 * A Post's comments as its Source shows them, and a box to add one. A comment is not saved here: it goes
 * straight to the Source with the reader's own key, and what the Source answers (its limits, its rules) is shown as is.
 */
export function Comments({ postId, source }: { postId: string; source: SourceInfo }) {
  const client = useQueryClient();
  const canRead = source.capabilities.includes("comment_read");
  const canPost = source.capabilities.includes("comment");
  const comments = useQuery(commentsQuery(postId, canRead));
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
  const blocked = !canPost ? m.comments_unsupported_post({ source: source.name }) : !hasKey ? m.comments_need_key({ source: source.name }) : null;

  return (
    <div className="flex flex-col gap-3">
      {!canRead ? (
        <p className="text-sm text-muted-foreground">{m.comments_unsupported({ source: source.name })}</p>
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
        <p className="text-sm text-muted-foreground">{m.comments_empty()}</p>
      ) : (
        <ul className="flex flex-col gap-3">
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
                <p className="flex flex-wrap items-baseline gap-x-2 text-xs text-muted-foreground">
                  <span className="font-medium text-foreground">{comment.author ?? m.comments_unknown_author()}</span>
                  <span>{timeText(comment.createdAt)}</span>
                  {comment.score === null ? null : (
                    <span aria-label={m.comments_score({ score: comment.score })}>
                      {comment.score > 0 ? `+${comment.score}` : comment.score}
                    </span>
                  )}
                </p>
                <p className="text-sm break-words whitespace-pre-wrap">{comment.body}</p>
              </div>
            </li>
          ))}
        </ul>
      )}

      <form
        className="flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          send.mutate();
        }}
      >
        <label
          htmlFor={fieldId}
          className="text-sm font-medium"
        >
          {m.comments_label()}
        </label>
        <span title={blocked ?? undefined}>
          <textarea
            id={fieldId}
            value={body}
            onChange={(event) => {
              setBody(event.target.value);
            }}
            rows={3}
            maxLength={2000}
            disabled={blocked !== null}
            aria-describedby={`${fieldId}-note`}
            className="w-full resize-y rounded-lg border bg-background px-2.5 py-2 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-60"
          />
        </span>
        <p
          id={`${fieldId}-note`}
          className="text-xs text-muted-foreground"
        >
          {blocked ?? m.comments_sent_direct({ source: source.name })}
        </p>
        {send.isError ? (
          <p
            role="alert"
            className="text-xs text-destructive"
          >
            {describeError(send.error, source.name)}
          </p>
        ) : null}
        <span
          title={blocked ?? undefined}
          className="w-fit"
        >
          <Button
            type="submit"
            size="sm"
            disabled={blocked !== null || send.isPending || body.trim() === ""}
          >
            {send.isPending ? m.comments_posting() : m.comments_post()}
          </Button>
        </span>
      </form>
    </div>
  );
}
