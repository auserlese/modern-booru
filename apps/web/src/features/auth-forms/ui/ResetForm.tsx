import { useState } from "react";
import { Link } from "react-router";

import { authApi } from "@/entities/account";
import { m } from "@/shared/i18n";
import { Button, buttonVariants } from "@/shared/ui/primitives/button";

import { describeAuthError } from "../model/describe-auth-error";
import { MIN_PASSWORD_LENGTH } from "../model/password-strength";
import { Field } from "@/shared/ui/components/Field";
import { FormError } from "./FormError";
import { StrengthMeter } from "./StrengthMeter";

export function ResetForm({ token }: { token: string | null }) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [problem, setProblem] = useState<string>();
  const [error, setError] = useState<string>();
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!token) {
    return (
      <div className="flex flex-col gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">{m.auth_reset_invalid_title()}</h1>
          <p className="text-muted-foreground">{m.auth_error_invalid_token()}</p>
        </div>
        <Link
          to="/recover"
          className={buttonVariants({ className: "h-10" })}
        >
          {m.auth_reset_ask_again()}
        </Link>
      </div>
    );
  }

  if (done) {
    return (
      <div className="flex flex-col gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">{m.auth_reset_done_title()}</h1>
          <p className="text-muted-foreground">{m.auth_reset_done_lead()}</p>
        </div>
        <Link
          to="/login"
          className={buttonVariants({ className: "h-10" })}
        >
          {m.auth_login_submit()}
        </Link>
      </div>
    );
  }

  const submit = async (event: React.SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(undefined);

    if (password.length < MIN_PASSWORD_LENGTH) {
      setProblem(m.auth_error_password_short());

      return;
    }

    if (password !== confirm) {
      setProblem(m.auth_error_password_mismatch());

      return;
    }

    setProblem(undefined);
    setBusy(true);

    try {
      await authApi.resetPassword(token, password);
      setDone(true);
    } catch (failure: unknown) {
      setError(describeAuthError(failure));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      onSubmit={(event) => void submit(event)}
      noValidate
      className="flex flex-col gap-4"
    >
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">{m.auth_reset_title()}</h1>
        <p className="text-muted-foreground">{m.auth_reset_lead()}</p>
      </div>
      <FormError message={error} />
      <div className="flex flex-col gap-2">
        <Field
          label={m.auth_new_password_label()}
          name="new-password"
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(event) => {
            setPassword(event.target.value);
          }}
        />
        <StrengthMeter password={password} />
      </div>
      <Field
        label={m.auth_confirm_label()}
        name="confirm-password"
        type="password"
        autoComplete="new-password"
        error={problem}
        value={confirm}
        onChange={(event) => {
          setConfirm(event.target.value);
        }}
      />
      <Button
        type="submit"
        disabled={busy}
        className="h-10"
      >
        {busy ? m.auth_saving() : m.auth_reset_submit()}
      </Button>
    </form>
  );
}
