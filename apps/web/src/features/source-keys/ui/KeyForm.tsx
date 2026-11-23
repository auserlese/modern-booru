import { useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";

import { useAccount } from "@/entities/account";
import { credentialsQuery, useConnectCredential } from "@/entities/credential";
import { sourceCopy } from "@/entities/source";
import { ApiError, type CredentialStatus, type SourceInfo } from "@/shared/api";
import { m } from "@/shared/i18n";
import { describeError } from "@/shared/ui/components/describe-error";
import { Field } from "@/shared/ui/components/Field";
import { Button } from "@/shared/ui/primitives/button";
import { Checkbox } from "@/shared/ui/primitives/checkbox";
import { Input } from "@/shared/ui/primitives/input";

function EyeIcon({ off }: { off: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="size-4"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
      <circle
        cx="12"
        cy="12"
        r="3"
      />
      {off ? <path d="M3 3l18 18" /> : null}
    </svg>
  );
}

function failureText(error: unknown, source: SourceInfo): string {
  if (error instanceof ApiError && error.code === "forbidden") {
    return m.source_key_error_rejected({ source: source.name });
  }

  return describeError(error, source.name);
}

/**
 * Asks for the key and tests it against the Source before keeping it. The key lives only in this component's
 * state until the API has it; it is never written to browser storage, and the field is empty again on the next edit.
 */
export function KeyForm({
  source,
  existing,
  onDone,
  onCancel,
}: {
  source: SourceInfo;
  existing?: CredentialStatus | undefined;
  onDone: () => void;
  onCancel: () => void;
}) {
  const copy = sourceCopy(source);
  const connect = useConnectCredential();
  const [user, setUser] = useState(existing?.user ?? "");
  const [key, setKey] = useState("");
  const [shown, setShown] = useState(false);
  const { account } = useAccount();
  const savingEnabled = useQuery(credentialsQuery).data?.savingEnabled ?? false;
  const [remember, setRemember] = useState(existing?.storage === "saved");
  const rememberId = useId();
  const keyId = useId();
  const noteId = useId();

  const submit = (event: React.SyntheticEvent) => {
    event.preventDefault();
    connect.mutate(
      { source: source.id, user: user.trim(), key: key.trim(), save: remember && account !== null },
      {
        onSuccess: () => {
          setKey("");
          onDone();
        },
      }
    );
  };

  return (
    <form
      onSubmit={submit}
      aria-label={`${m.source_key_add()}: ${source.name}`}
      className="mt-3 flex flex-col gap-3 rounded-lg border bg-background p-3"
    >
      <div className="text-xs text-muted-foreground">
        <p>{copy.hint}</p>
        <p className="mt-1">
          <span className="font-medium text-foreground">{m.source_key_perk_label()}: </span>
          {copy.perk}
        </p>
      </div>
      <Field
        label={copy.userLabel}
        value={user}
        onChange={(event) => {
          setUser(event.target.value);
        }}
        autoComplete="off"
        required
      />
      <div className="flex flex-col gap-1.5">
        <label
          htmlFor={keyId}
          className="text-sm font-medium"
        >
          {m.source_key_field_key()}
        </label>
        <div className="relative">
          <Input
            id={keyId}
            type={shown ? "text" : "password"}
            value={key}
            onChange={(event) => {
              setKey(event.target.value);
            }}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            required
            aria-describedby={noteId}
            aria-invalid={connect.isError ? true : undefined}
            className="pr-10"
          />
          <button
            type="button"
            onClick={() => {
              setShown((value) => !value);
            }}
            aria-pressed={shown}
            aria-label={shown ? m.source_key_hide() : m.source_key_show()}
            title={shown ? m.source_key_hide() : m.source_key_show()}
            className="absolute inset-y-0 right-0 inline-flex w-10 items-center justify-center rounded-r-lg text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <EyeIcon off={shown} />
          </button>
        </div>
        <p
          id={noteId}
          className="text-xs text-muted-foreground"
        >
          {remember ? m.source_key_remember_hint({ source: source.name }) : m.source_key_session()}
        </p>
      </div>
      {savingEnabled ? (
        account ? (
          <div className="flex items-start gap-2">
            <Checkbox
              id={rememberId}
              checked={remember}
              onCheckedChange={(value) => {
                setRemember(value);
              }}
            />
            <label
              htmlFor={rememberId}
              className="text-sm"
            >
              {m.source_key_remember_label()}
            </label>
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">{m.source_key_remember_login()}</p>
        )
      ) : null}
      {connect.isError ? (
        <p
          role="alert"
          className="text-xs text-destructive"
        >
          {failureText(connect.error, source)}
        </p>
      ) : null}
      <div className="flex gap-2">
        <Button
          type="submit"
          size="sm"
          disabled={connect.isPending || !user.trim() || !key.trim()}
        >
          {connect.isPending ? m.source_key_testing() : m.source_key_save()}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={onCancel}
        >
          {m.source_key_cancel()}
        </Button>
      </div>
    </form>
  );
}
