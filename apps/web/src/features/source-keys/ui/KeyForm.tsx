import { zodResolver } from "@hookform/resolvers/zod";
import { usePostHog } from "@posthog/react";
import { useId } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { z } from "zod";

import { useAccount } from "~/entities/account";
import { useConnectCredential } from "~/entities/credential";
import { sourceCopy, useSavingEnabled } from "~/entities/source";
import { ApiError, type CredentialStatus, type SourceInfo } from "~/shared/api";
import { m } from "~/shared/i18n";
import { describeError } from "~/shared/ui/components/describe-error";
import { Field } from "~/shared/ui/components/Field";
import { Button } from "~/shared/ui/primitives/button";
import { Checkbox } from "~/shared/ui/primitives/checkbox";

const schema = z.object({
  user: z
    .string()
    .trim()
    .min(1, { error: () => m.form_error_required() }),
  key: z
    .string()
    .trim()
    .min(1, { error: () => m.form_error_required() }),
  remember: z.boolean(),
});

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
  const posthog = usePostHog();
  const connect = useConnectCredential();
  const { account } = useAccount();
  const savingEnabled = useSavingEnabled();
  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { user: existing?.user ?? "", key: "", remember: existing?.storage === "saved" },
  });
  const remember = useWatch({ control, name: "remember" });
  const rememberId = useId();

  const submit = handleSubmit((values) => {
    connect.mutate(
      {
        source: source.id,
        user: values.user,
        key: values.key,
        save: values.remember && account !== null,
      },
      {
        onSuccess: () => {
          posthog?.capture("source_credential_connected", { source_id: source.id });
          reset({ ...values, key: "" });
          onDone();
        },
      }
    );
  });

  return (
    <form
      onSubmit={(event) => void submit(event)}
      noValidate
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
        error={errors.user?.message}
        {...register("user")}
        autoComplete="off"
      />
      <Field
        label={m.source_key_field_key()}
        type="password"
        revealLabels={{ show: m.source_key_show(), hide: m.source_key_hide() }}
        error={errors.key?.message}
        {...register("key")}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        aria-invalid={connect.isError ? true : undefined}
        hint={
          remember ? m.source_key_remember_hint({ source: source.name }) : m.source_key_session()
        }
      />
      {savingEnabled ? (
        account ? (
          <div className="flex items-start gap-2">
            <Controller
              control={control}
              name="remember"
              render={({ field }) => (
                <Checkbox
                  id={rememberId}
                  checked={field.value}
                  onCheckedChange={field.onChange}
                />
              )}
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
          disabled={connect.isPending}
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
