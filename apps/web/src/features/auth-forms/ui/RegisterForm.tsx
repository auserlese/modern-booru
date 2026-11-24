import { useState } from "react";
import { Link, useNavigate } from "react-router";

import { authApi } from "@/entities/account";
import { m } from "@/shared/i18n";
import { cn } from "@/shared/lib/cn";

import { describeAuthError } from "../model/describe-auth-error";
import { MIN_PASSWORD_LENGTH } from "../model/password-strength";
import { AuthButton, AuthCheck, AuthField, AuthIntro } from "./AuthParts";
import { FormError } from "./FormError";
import { StrengthMeter } from "./StrengthMeter";

const USERNAME = /^[a-z0-9_.]{3,24}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Problems = Partial<Record<"username" | "email" | "password" | "confirm" | "adult", string>>;

function validate(values: {
  username: string;
  email: string;
  password: string;
  confirm: string;
  adult: boolean;
}): Problems {
  const problems: Problems = {};

  if (!USERNAME.test(values.username)) {
    problems.username = m.auth_error_username_invalid();
  }

  if (!EMAIL.test(values.email)) {
    problems.email = m.auth_error_email_invalid();
  }

  if (values.password.length < MIN_PASSWORD_LENGTH) {
    problems.password = m.auth_error_password_short();
  }

  if (values.confirm !== values.password) {
    problems.confirm = m.auth_error_password_mismatch();
  }

  if (!values.adult) {
    problems.adult = m.auth_error_required();
  }

  return problems;
}

export function RegisterForm() {
  const navigate = useNavigate();
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [adult, setAdult] = useState(false);
  const [problems, setProblems] = useState<Problems>({});
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const usernameBad = username !== "" && !USERNAME.test(username);

  const submit = async (event: React.SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    const found = validate({ username, email, password, confirm, adult });

    setProblems(found);
    setError(undefined);

    if (Object.keys(found).length > 0) {
      return;
    }

    setBusy(true);

    try {
      await authApi.signUp({ username, email: email.trim(), password });
      await navigate(
        `/verify?email=${encodeURIComponent(email.trim())}&username=${encodeURIComponent(username)}`
      );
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
      <AuthIntro title={m.auth_register_title()}>{m.auth_register_lead()}</AuthIntro>
      <FormError message={error} />
      <AuthField
        label={m.auth_username_label()}
        name="username"
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        autoFocus
        aside={
          <span
            className={cn("font-mono text-[11.5px]", usernameBad ? "text-destructive" : "text-subtle")}
          >
            {m.auth_username_rules()}
          </span>
        }
        hint={m.auth_username_hint()}
        error={problems.username}
        value={username}
        onChange={(event) => {
          setUsername(event.target.value);
        }}
      />
      <AuthField
        label={m.auth_email_label()}
        name="email"
        type="email"
        autoComplete="email"
        hint={m.auth_email_hint()}
        error={problems.email}
        value={email}
        onChange={(event) => {
          setEmail(event.target.value);
        }}
      />
      <AuthField
        label={m.auth_password_label()}
        name="new-password"
        type="password"
        autoComplete="new-password"
        error={problems.password}
        value={password}
        onChange={(event) => {
          setPassword(event.target.value);
        }}
      />
      <StrengthMeter password={password} />
      <AuthField
        label={m.auth_confirm_label()}
        name="confirm-password"
        type="password"
        autoComplete="new-password"
        error={problems.confirm}
        value={confirm}
        onChange={(event) => {
          setConfirm(event.target.value);
        }}
      />
      <AuthCheck
        name="adult"
        checked={adult}
        error={problems.adult}
        onChange={(event) => {
          setAdult(event.target.checked);
        }}
      >
        {m.auth_adult_prefix()}
        <Link
          to="/terms"
          target="_blank"
          className="text-foreground underline underline-offset-2"
        >
          {m.auth_terms_link()}
        </Link>
        {m.auth_adult_and()}
        <Link
          to="/rules"
          target="_blank"
          className="text-foreground underline underline-offset-2"
        >
          {m.auth_rules_link()}
        </Link>
      </AuthCheck>
      <AuthButton busy={busy}>{m.auth_register_submit()}</AuthButton>
    </form>
  );
}
