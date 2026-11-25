import { useState } from "react";

import { authApi } from "@/entities/account";
import { m } from "@/shared/i18n";

import { describeAuthError } from "../model/describe-auth-error";
import { MIN_PASSWORD_LENGTH } from "../model/password-strength";
import { AuthButton, AuthDone, AuthField, AuthIntro } from "./AuthParts";
import { authButton } from "./auth-styles";
import { FormError } from "./FormError";
import { StrengthMeter } from "./StrengthMeter";
import { AppLink } from "@/shared/ui/components/app-link";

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
        <AuthIntro title={m.auth_reset_invalid_title()}>{m.auth_error_invalid_token()}</AuthIntro>
        <AppLink
          to="/recover"
          className={authButton()}
        >
          {m.auth_reset_ask_again()}
        </AppLink>
      </div>
    );
  }

  if (done) {
    return (
      <div className="flex flex-col gap-4">
        <AuthDone />
        <AuthIntro title={m.auth_reset_done_title()}>{m.auth_reset_done_lead()}</AuthIntro>
        <AppLink
          to="/login"
          className={authButton()}
        >
          {m.auth_continue_login()}
        </AppLink>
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
      <AuthIntro title={m.auth_reset_title()}>{m.auth_reset_lead()}</AuthIntro>
      <FormError message={error} />
      <AuthField
        label={m.auth_new_password_label()}
        name="new-password"
        type="password"
        autoComplete="new-password"
        autoFocus
        value={password}
        onChange={(event) => {
          setPassword(event.target.value);
        }}
      />
      <StrengthMeter password={password} />
      <AuthField
        label={m.auth_confirm_new_label()}
        name="confirm-password"
        type="password"
        autoComplete="new-password"
        error={problem}
        value={confirm}
        onChange={(event) => {
          setConfirm(event.target.value);
        }}
      />
      <AuthButton busy={busy}>{m.auth_reset_submit()}</AuthButton>
    </form>
  );
}
