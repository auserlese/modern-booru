import { useQuery } from "@tanstack/react-query";
import { type FormEvent, useEffect, useId, useState } from "react";
import { LuArrowRight, LuCheck, LuRotateCw } from "react-icons/lu";

import { useConnectCredential } from "~/entities/credential";
import { sourceCopy, useSavingEnabled } from "~/entities/source";
import { historyQuery, useCancelHistory, useKeepSynced, useStartHistory } from "~/entities/history";
import { categoryText } from "~/entities/tag";
import { tasteQuery } from "~/entities/taste";
import {
  ApiError,
  type HistoryKind,
  type HistoryStatus,
  type SourceInfo,
  type TasteTag,
} from "~/shared/api";
import { m } from "~/shared/i18n";
import { cn } from "~/shared/lib/cn";
import { formatCount, tagLabel } from "~/shared/lib/format";
import { describeError } from "~/shared/ui/components/describe-error";
import { Field } from "~/shared/ui/components/Field";
import { Button } from "~/shared/ui/primitives/button";
import { Switch } from "~/shared/ui/primitives/switch";

import { isActive, noHistoryReason, type SetupStep, setupSteps, stepOf } from "../model/history";
import { TastePreview } from "./TastePreview";

const stepLabel: Record<SetupStep, () => string> = {
  connect: m.history_step_connect,
  import: m.history_step_import,
  review: m.history_step_review,
};

const readLabel: Record<HistoryKind, () => string> = {
  favorites: m.history_read_favorites,
  upVotes: m.history_read_up,
  downVotes: m.history_read_down,
};

const readingLabel: Record<HistoryKind, () => string> = {
  favorites: m.history_reading_favorites,
  upVotes: m.history_reading_up,
  downVotes: m.history_reading_down,
};

const LIKES_SHOWN = 8;
const DISLIKES_SHOWN = 5;

const panel = "flex flex-col gap-4 rounded-lg border bg-card p-4";
const eyebrow = "text-[11px] tracking-[0.08em] text-subtle uppercase";

/** The clock, ticking once a second while `running`, so a countdown renders from state instead of reading the time mid-render. */
function useClock(running: boolean): number {
  const [now, setNow] = useState(0);

  useEffect(() => {
    const tick = () => {
      setNow(Date.now());
    };
    const timer = running ? setInterval(tick, 1000) : undefined;

    if (running) {
      tick();
    }

    return () => {
      clearInterval(timer);
    };
  }, [running]);

  return now;
}

/**
 * The bottom bar of a step, edge to edge inside the panel: the way out on the left, the way forward on the right,
 * so the primary action sits in the same place on every step.
 */
function StepFooter({ start, end }: { start?: React.ReactNode; end?: React.ReactNode }) {
  return (
    <div className="-mx-4 -mb-4 flex min-h-13 flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-b-lg border-t bg-background/40 px-4 py-2.5">
      <div className="flex min-w-0 items-center gap-2">{start}</div>
      <div className="ml-auto flex items-center gap-2">{end}</div>
    </div>
  );
}

function Steps({ current }: { current: SetupStep }) {
  const at = setupSteps.indexOf(current);

  return (
    <ol className="flex items-center gap-3">
      {setupSteps.map((step, index) => {
        const done = index < at;
        const here = index === at;

        return (
          <li
            key={step}
            aria-current={here ? "step" : undefined}
            className="flex min-w-0 flex-1 items-center gap-3 last:flex-none"
          >
            <span className="flex shrink-0 items-center gap-2">
              <span
                className={cn(
                  "flex size-6 items-center justify-center rounded-full border font-mono text-[11px] font-medium transition-colors",
                  done && "border-success/60 bg-success/15 text-success",
                  here &&
                    "border-primary bg-primary text-primary-foreground ring-4 ring-primary/15",
                  !done && !here && "border-border-strong text-subtle"
                )}
              >
                {done ? (
                  <LuCheck
                    size={13}
                    strokeWidth={3}
                  />
                ) : (
                  index + 1
                )}
              </span>
              <span
                className={cn(
                  "text-xs whitespace-nowrap",
                  here
                    ? "font-medium text-foreground"
                    : done
                      ? "text-muted-foreground"
                      : "text-subtle",
                  !here && "max-sm:sr-only"
                )}
              >
                {stepLabel[step]()}
                {done ? <span className="sr-only"> ({m.history_step_done()})</span> : null}
              </span>
            </span>
            {index < setupSteps.length - 1 ? (
              <span
                aria-hidden
                className={cn("h-px min-w-4 flex-1", done ? "bg-success/50" : "bg-border")}
              />
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

/** What the import reads from the Source, said once and plainly; the person can opt out, not pick and choose. */
function WhatWeRead({ source, kinds }: { source: SourceInfo; kinds: readonly HistoryKind[] }) {
  return (
    <div className="flex flex-col gap-2">
      <h3 className={eyebrow}>{m.history_read_title()}</h3>
      <ul className="flex flex-col gap-1.5">
        {kinds.map((kind) => (
          <li
            key={kind}
            className="flex items-center gap-2 text-sm"
          >
            <LuCheck
              className="shrink-0 text-success"
              size={14}
            />
            {readLabel[kind]()}
          </li>
        ))}
      </ul>
      <p className="text-xs text-subtle">{m.history_read_unchanged({ source: source.name })}</p>
    </div>
  );
}

/** The tags as small chips: they show what the history says, and are not controls. */
function TagList({ tags }: { tags: readonly TasteTag[] }) {
  return (
    <ul className="flex flex-wrap gap-1.5">
      {tags.map((tag) => (
        <li
          key={tag.name}
          className={cn(
            "rounded-full border px-2 py-0.5 font-mono text-xs",
            categoryText[tag.category]
          )}
        >
          {tagLabel(tag.name)}
        </li>
      ))}
    </ul>
  );
}

function connectError(error: unknown, source: SourceInfo): string {
  return error instanceof ApiError && error.code === "forbidden"
    ? m.source_key_error_rejected({ source: source.name })
    : describeError(error, source.name);
}

/**
 * Tests the key against the Source and keeps it on the Account: the import runs in the background, after this
 * page and this session, so a key kept only for the session could not carry it. The import is on unless turned off here.
 */
function ConnectStep({
  source,
  kinds,
  onCancel,
  onConnectedOnly,
}: {
  source: SourceInfo;
  kinds: readonly HistoryKind[];
  onCancel: () => void;
  onConnectedOnly: () => void;
}) {
  const connect = useConnectCredential();
  const start = useStartHistory();
  const savingEnabled = useSavingEnabled();
  const [user, setUser] = useState("");
  const [key, setKey] = useState("");
  const [bringIn, setBringIn] = useState(true);
  const [tried, setTried] = useState(false);
  const bringInId = useId();
  const canImport = kinds.length > 0 && savingEnabled;
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setTried(true);

    if (!user.trim() || !key.trim()) {
      return;
    }

    // One sequence, not callbacks on this form: saving the key moves the page to the next step and unmounts the
    // form, and a callback on an unmounted form never runs. The failure of either call shows where the person is.
    try {
      await connect.mutateAsync({
        source: source.id,
        user: user.trim(),
        key: key.trim(),
        save: savingEnabled,
      });

      if (canImport && bringIn) {
        await start.mutateAsync(source.id);
      } else {
        onConnectedOnly();
      }
    } catch {
      // `connect.isError` carries the key's failure; a failed start leaves the Source connected with the import not started.
    }
  };

  return (
    <form
      onSubmit={(event) => {
        void submit(event);
      }}
      noValidate
      className={panel}
    >
      <p className="text-sm text-muted-foreground">
        {m.history_connect_body({ source: source.name })}
      </p>
      <Field
        label={sourceCopy(source).userLabel || m.history_connect_user()}
        value={user}
        onChange={(event) => {
          setUser(event.target.value);
        }}
        error={tried && !user.trim() ? m.form_error_required() : undefined}
        autoComplete="off"
        inputClassName="ph-no-capture"
      />
      <Field
        label={m.source_key_field_key()}
        type="password"
        revealLabels={{ show: m.source_key_show(), hide: m.source_key_hide() }}
        value={key}
        onChange={(event) => {
          setKey(event.target.value);
        }}
        error={tried && !key.trim() ? m.form_error_required() : undefined}
        aria-invalid={connect.isError ? true : undefined}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
      />
      {canImport ? (
        <div className="flex flex-col gap-3 rounded-md border bg-background p-3">
          <WhatWeRead
            source={source}
            kinds={kinds}
          />
          <div className="flex items-start justify-between gap-4 border-t pt-3">
            <label
              htmlFor={bringInId}
              className="flex flex-col gap-0.5 text-sm"
            >
              {m.history_bring_in_label()}
              <span className="text-xs text-muted-foreground">{m.history_bring_in_hint()}</span>
            </label>
            <Switch
              id={bringInId}
              checked={bringIn}
              onCheckedChange={setBringIn}
            />
          </div>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">
          {kinds.length === 0
            ? (noHistoryReason[source.id]?.() ??
              m.history_unsupported_generic({ source: source.name }))
            : m.history_saving_off()}
        </p>
      )}
      {connect.isError ? (
        <p
          role="alert"
          className="text-xs text-destructive"
        >
          {connectError(connect.error, source)}
        </p>
      ) : null}
      <StepFooter
        start={
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={onCancel}
          >
            {m.source_key_cancel()}
          </Button>
        }
        end={
          <Button
            type="submit"
            size="sm"
            disabled={connect.isPending || start.isPending}
          >
            {connect.isPending
              ? m.source_key_testing()
              : canImport && bringIn
                ? m.history_connect_submit()
                : m.source_key_save()}
            <LuArrowRight data-icon="inline-end" />
          </Button>
        }
      />
    </form>
  );
}

/** Connected earlier, history not brought in yet: the same list, and one button to start. */
function ReadyStep({
  source,
  kinds,
  onLater,
}: {
  source: SourceInfo;
  kinds: readonly HistoryKind[];
  onLater: () => void;
}) {
  const start = useStartHistory();

  return (
    <section className={panel}>
      <div className="flex flex-col gap-1">
        <h2 className="text-sm font-medium">{m.history_ready_title({ source: source.name })}</h2>
        <p className="text-xs text-muted-foreground">{m.history_ready_body()}</p>
      </div>
      <WhatWeRead
        source={source}
        kinds={kinds}
      />
      {start.isError ? (
        <p
          role="alert"
          className="text-xs text-destructive"
        >
          {describeError(start.error, source.name)}
        </p>
      ) : null}
      <StepFooter
        start={
          <Button
            size="sm"
            variant="ghost"
            onClick={onLater}
          >
            {m.history_ready_later()}
          </Button>
        }
        end={
          <Button
            size="sm"
            disabled={start.isPending}
            onClick={() => {
              start.mutate(source.id);
            }}
          >
            {m.history_ready_start()}
            <LuArrowRight data-icon="inline-end" />
          </Button>
        }
      />
    </section>
  );
}

/** One segment per kind: the ones read are full, the one being read moves, the rest wait. */
function KindProgress({ status }: { status: HistoryStatus }) {
  return (
    <div
      className="flex gap-1"
      aria-hidden
    >
      {status.kinds.map((kind, index) => (
        <span
          key={kind}
          className="h-1 flex-1 overflow-hidden rounded-full bg-muted"
        >
          <span
            className={cn(
              "block h-full rounded-full",
              index < status.kindIndex && "w-full bg-primary",
              index === status.kindIndex &&
                (status.state === "waiting"
                  ? "w-1/2 bg-warning"
                  : status.state === "failed"
                    ? "w-1/2 bg-destructive"
                    : "w-1/2 animate-pulse bg-primary motion-reduce:animate-none"),
              index > status.kindIndex && "w-0"
            )}
          />
        </span>
      ))}
    </div>
  );
}

function importText(status: HistoryStatus, source: SourceInfo, now: number): string {
  const kind = status.kinds[status.kindIndex] ?? "favorites";

  if (status.state === "failed") {
    return status.error === "credentials_required"
      ? m.history_failed_key({ source: source.name })
      : m.history_failed({ source: source.name });
  }

  if (status.state === "waiting") {
    const seconds = Math.max(
      1,
      Math.ceil(((status.resumeAt ? Date.parse(status.resumeAt) : now) - now) / 1000)
    );

    return status.error === "upstream_rate_limited"
      ? m.history_import_waiting({ source: source.name, seconds })
      : m.history_import_unavailable({ source: source.name, seconds });
  }

  return status.read === 0
    ? readingLabel[kind]()
    : m.history_import_progress({ read: formatCount(status.read), reading: readingLabel[kind]() });
}

function ImportStep({
  source,
  status,
  onCanceled,
}: {
  source: SourceInfo;
  status: HistoryStatus;
  onCanceled: () => void;
}) {
  const cancel = useCancelHistory();
  const start = useStartHistory();
  const now = useClock(status.state === "waiting");
  // Taste is worked out from what has landed so far; the API says when it changes, and it is read again then.
  const taste = useQuery({ ...tasteQuery(source.id), enabled: status.read > 0 });
  const learning = taste.data?.likes.slice(0, LIKES_SHOWN) ?? [];

  return (
    <section className={panel}>
      <div className="flex flex-col gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="text-sm font-medium">{m.history_import_title({ source: source.name })}</h2>
          <p
            className={cn(
              "text-xs tabular-nums",
              status.state === "waiting"
                ? "text-warning"
                : status.state === "failed"
                  ? "text-destructive"
                  : "text-muted-foreground"
            )}
            aria-live="polite"
          >
            {importText(status, source, now)}
          </p>
        </div>
        <KindProgress status={status} />
      </div>
      {learning.length > 0 ? (
        <div className="flex flex-col gap-2">
          <h3 className={eyebrow}>{m.history_import_learning()}</h3>
          <TagList tags={learning} />
        </div>
      ) : null}
      <StepFooter
        start={
          status.state === "failed" ? (
            <Button
              size="sm"
              variant="outline"
              disabled={start.isPending}
              onClick={() => {
                start.mutate(source.id);
              }}
            >
              <LuRotateCw data-icon="inline-start" />
              {m.history_retry()}
            </Button>
          ) : (
            <p className="text-xs text-subtle">{m.history_import_leave()}</p>
          )
        }
        end={
          <Button
            size="sm"
            variant="ghost"
            disabled={cancel.isPending}
            onClick={() => {
              cancel.mutate(source.id, { onSuccess: onCanceled });
            }}
          >
            {m.history_import_cancel()}
          </Button>
        }
      />
    </section>
  );
}

function ReviewStep({
  source,
  status,
  onFinish,
}: {
  source: SourceInfo;
  status: HistoryStatus;
  onFinish: () => void;
}) {
  const keepId = useId();
  const taste = useQuery(tasteQuery(source.id));
  const keepSynced = useKeepSynced();
  const likes = taste.data?.likes.slice(0, LIKES_SHOWN) ?? [];
  const dislikes = taste.data?.dislikes.slice(0, DISLIKES_SHOWN) ?? [];

  return (
    <section className={panel}>
      <div className="flex flex-col gap-1">
        <h2 className="text-sm font-medium">{m.history_review_title()}</h2>
        <p className="text-sm text-muted-foreground">
          {m.history_review_body({ count: formatCount(status.total ?? 0), source: source.name })}
        </p>
      </div>
      {taste.isPending ? (
        <p className="text-xs text-muted-foreground">{m.history_review_loading()}</p>
      ) : likes.length === 0 ? (
        <p className="text-xs text-muted-foreground">{m.history_review_empty()}</p>
      ) : (
        <div className="flex flex-col gap-2">
          <h3 className={eyebrow}>{m.history_review_likes()}</h3>
          <TagList tags={likes} />
        </div>
      )}
      <TastePreview
        source={source.id}
        tags={likes}
      />
      {dislikes.length > 0 ? (
        <div className="flex flex-col gap-2">
          <h3 className={eyebrow}>{m.history_review_avoids()}</h3>
          <TagList tags={dislikes} />
        </div>
      ) : null}
      <div className="flex items-start justify-between gap-4 rounded-md border bg-background p-3">
        <label
          htmlFor={keepId}
          className="flex flex-col gap-0.5 text-sm"
        >
          {m.history_review_keep({ source: source.name })}
          <span className="text-xs text-muted-foreground">
            {m.history_review_keep_hint({ source: source.name })}
          </span>
        </label>
        <Switch
          id={keepId}
          checked={status.keepSynced}
          disabled={keepSynced.isPending}
          onCheckedChange={(checked) => {
            keepSynced.mutate({ source: source.id, keepSynced: checked });
          }}
        />
      </div>
      <StepFooter
        end={
          <Button
            size="sm"
            onClick={onFinish}
          >
            {m.history_review_finish()}
            <LuArrowRight data-icon="inline-end" />
          </Button>
        }
      />
    </section>
  );
}

/**
 * The only way to give a Source a key, and with it the import of the Account's own favorites and votes:
 * connect, bring in, then check what For You learned. Each step follows from the key and the import's state on the API.
 */
export function HistorySetup({
  source,
  connected,
  onCancel,
  onConnectedOnly,
  onCanceled,
  onFinish,
}: {
  source: SourceInfo;
  connected: boolean;
  onCancel: () => void;
  onConnectedOnly: () => void;
  onCanceled: () => void;
  onFinish: () => void;
}) {
  const history = useQuery(historyQuery);
  const status = history.data?.items.find((item) => item.source === source.id);
  const kinds = status?.kinds ?? [];
  const step = stepOf(connected, status);

  return (
    <div className="flex flex-col gap-5">
      {kinds.length > 0 ? <Steps current={step} /> : null}
      {step === "connect" ? (
        <ConnectStep
          source={source}
          kinds={kinds}
          onCancel={onCancel}
          onConnectedOnly={onConnectedOnly}
        />
      ) : null}
      {step === "import" && kinds.length === 0 ? (
        <section className={panel}>
          <p className="text-sm">{m.history_connected({ source: source.name })}</p>
          <p className="text-xs text-muted-foreground">
            {noHistoryReason[source.id]?.() ??
              m.history_unsupported_generic({ source: source.name })}
          </p>
        </section>
      ) : null}
      {step === "import" && kinds.length > 0 && status?.state === "idle" ? (
        <ReadyStep
          source={source}
          kinds={kinds}
          onLater={onCancel}
        />
      ) : null}
      {step === "import" && status && (isActive(status) || status.state === "failed") ? (
        <ImportStep
          source={source}
          status={status}
          onCanceled={onCanceled}
        />
      ) : null}
      {step === "review" && status ? (
        <ReviewStep
          source={source}
          status={status}
          onFinish={onFinish}
        />
      ) : null}
    </div>
  );
}
