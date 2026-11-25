import { useState } from "react";
import { useNavigate } from "react-router";

import { useAuthActions } from "@/entities/account";
import { m } from "@/shared/i18n";

import { describeAuthError, isUnverified } from "../model/describe-auth-error";
import { AuthButton, AuthCheck, AuthField, AuthIntro } from "./AuthParts";
import { authLink } from "./auth-styles";
import { FormError } from "./FormError";
import { AppLink } from "@/shared/ui/components/app-link";

export function LoginForm({ verified }: { verified: boolean }) {
  const { logIn } = useAuthActions();
  const navigate = useNavigate();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError(undefined);

    try {
      await logIn(identifier.trim(), password, remember);
      await navigate("/");
    } catch (failure: unknown) {
      if (isUnverified(failure) && identifier.includes("@")) {
        await navigate(`/verify?email=${encodeURIComponent(identifier.trim())}`);
      } else {
        setError(describeAuthError(failure));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      onSubmit={(event) => void submit(event)}
      className="flex flex-col gap-4"
    >
      <AuthIntro title={m.auth_login_title()}>{m.auth_login_lead()}</AuthIntro>
      {verified ? (
        <p
          role="status"
          className="rounded-lg border border-success/40 bg-success/10 px-3 py-2.5 text-[13px] text-success"
        >
          {m.auth_verified_banner()}
        </p>
      ) : null}
      <FormError message={error} />
      <AuthField
        label={m.auth_identifier_label()}
        name="identifier"
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        autoFocus
        required
        value={identifier}
        onChange={(event) => {
          setIdentifier(event.target.value);
        }}
      />
      <AuthField
        label={m.auth_password_label()}
        name="password"
        type="password"
        autoComplete="current-password"
        required
        aside={
          <AppLink
            to="/recover"
            className={authLink}
          >
            {m.auth_forgot_link()}
          </AppLink>
        }
        value={password}
        onChange={(event) => {
          setPassword(event.target.value);
        }}
      />
      <AuthCheck
        name="remember"
        checked={remember}
        onChange={(event) => {
          setRemember(event.target.checked);
        }}
      >
        {m.auth_remember_label()}
      </AuthCheck>
      <AuthButton busy={busy}>{m.auth_login_submit()}</AuthButton>
    </form>
  );
}
