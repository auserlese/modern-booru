import { useState } from "react";
import { useNavigate } from "react-router";

import { authApi } from "@/entities/account";
import { m } from "@/shared/i18n";
import { Button } from "@/shared/ui/primitives/button";
import { Checkbox } from "@/shared/ui/primitives/checkbox";

import { describeAuthError } from "../model/describe-auth-error";
import { MIN_PASSWORD_LENGTH } from "../model/password-strength";
import { Field } from "@/shared/ui/components/Field";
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
    problems.adult = m.auth_error_adult();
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
      await navigate(`/verify?email=${encodeURIComponent(email.trim())}`);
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
        <h1 className="text-2xl font-semibold tracking-tight">{m.auth_register_title()}</h1>
        <p className="text-muted-foreground">{m.auth_register_lead()}</p>
      </div>
      <FormError message={error} />
      <Field
        label={m.auth_username_label()}
        name="username"
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        hint={m.auth_username_hint()}
        error={problems.username}
        value={username}
        onChange={(event) => {
          setUsername(event.target.value);
        }}
      />
      <Field
        label={m.auth_email_label()}
        name="email"
        type="email"
        autoComplete="email"
        error={problems.email}
        value={email}
        onChange={(event) => {
          setEmail(event.target.value);
        }}
      />
      <div className="flex flex-col gap-2">
        <Field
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
      </div>
      <Field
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
      <div className="flex flex-col gap-1.5">
        <label className="flex cursor-pointer items-start gap-2.5 text-sm">
          <Checkbox
            name="adult"
            checked={adult}
            onCheckedChange={setAdult}
            className="mt-0.5"
            aria-invalid={problems.adult ? true : undefined}
          />
          <span>{m.auth_adult_label()}</span>
        </label>
        {problems.adult ? <p className="text-xs text-destructive">{problems.adult}</p> : null}
      </div>
      <Button
        type="submit"
        disabled={busy}
        className="h-10"
      >
        {busy ? m.auth_creating() : m.auth_register_submit()}
      </Button>
    </form>
  );
}
