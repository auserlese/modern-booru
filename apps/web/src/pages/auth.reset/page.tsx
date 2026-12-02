import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { useSearchParams } from "react-router";
import type { z } from "zod";

import { useResetPassword } from "~/entities/account";
import { useCapture } from "~/shared/analytics";
import { m } from "~/shared/i18n";
import { AppLink } from "~/shared/ui/components/app-link";
import { ValidatedInput } from "~/shared/ui/components/ValidatedInput";
import { Button } from "~/shared/ui/primitives/button";
import { Spinner } from "~/shared/ui/primitives/spinner";
import {
  AuthDone,
  AuthIntro,
  FormError,
  StrengthMeter,
  describeAuthError,
  newPasswordSchema,
} from "~/features/auth-forms";
import { pageMeta } from "~/shared/lib/page-meta";

function ResetForm({ token }: { token: string | null }) {
  const [error, setError] = useState<string>();
  const resetPassword = useResetPassword();
  const [done, setDone] = useState(false);
  const capture = useCapture();
  const form = useForm<z.input<typeof newPasswordSchema>>({
    resolver: zodResolver(newPasswordSchema),
    defaultValues: { password: "", confirm: "" },
  });
  const { handleSubmit, control } = form;
  const { isSubmitting } = form.formState;
  const typed = useWatch({ control, name: "password" });

  if (!token) {
    return (
      <div className="flex flex-col gap-4">
        <AuthIntro title={m.auth_reset_invalid_title()}>{m.auth_error_invalid_token()}</AuthIntro>

        <Button
          size="lg"
          render={<AppLink to="/auth/recover" />}
        >
          {m.auth_reset_ask_again()}
        </Button>
      </div>
    );
  }

  if (done) {
    return (
      <div className="flex flex-col gap-4">
        <AuthDone />

        <AuthIntro title={m.auth_reset_done_title()}>{m.auth_reset_done_lead()}</AuthIntro>

        <Button
          size="lg"
          render={<AppLink to="/login" />}
        >
          {m.auth_continue_login()}
        </Button>
      </div>
    );
  }

  const submit = handleSubmit(async ({ password }) => {
    setError(undefined);

    try {
      await resetPassword.mutateAsync({ token, password });
      capture("auth:password_reset_submit");
      setDone(true);
    } catch (failure: unknown) {
      setError(describeAuthError(failure));
    }
  });

  return (
    <form
      onSubmit={(event) => void submit(event)}
      noValidate
      className="flex flex-col gap-4"
    >
      <AuthIntro title={m.auth_reset_title()}>{m.auth_reset_lead()}</AuthIntro>

      <FormError message={error} />

      <ValidatedInput
        form={form}
        name="password"
        type="password"
        label={m.auth_new_password_label()}
        autoComplete="new-password"
        autoFocus
      />

      <StrengthMeter password={typed} />

      <ValidatedInput
        form={form}
        name="confirm"
        type="password"
        label={m.auth_confirm_new_label()}
        autoComplete="new-password"
      />

      <Button
        type="submit"
        size="lg"
        disabled={isSubmitting}
        aria-busy={isSubmitting || undefined}
      >
        {isSubmitting ? <Spinner aria-hidden /> : null}
        {m.auth_reset_submit()}
      </Button>
    </form>
  );
}

// oxlint-disable-next-line react/only-export-components -- `meta` is a React Router route module export
export const meta = () => pageMeta(m.meta_reset(), { noindex: true });

export default function ResetPage() {
  const [params] = useSearchParams();
  const failed = params.get("error") !== null;

  return <ResetForm token={failed ? null : params.get("token")} />;
}
