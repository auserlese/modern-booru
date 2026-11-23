import { useState } from "react";
import { Link, useNavigate } from "react-router";

import { useAuthActions } from "@/entities/account";
import { m } from "@/shared/i18n";
import { Button } from "@/shared/ui/primitives/button";

import { describeAuthError, isUnverified } from "../model/describe-auth-error";
import { Field } from "@/shared/ui/components/Field";
import { FormError } from "./FormError";

export function LoginForm({ verified }: { verified: boolean }) {
  const { logIn } = useAuthActions();
  const navigate = useNavigate();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError(undefined);

    try {
      await logIn(identifier.trim(), password);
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
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">{m.auth_login_title()}</h1>
        <p className="text-muted-foreground">{m.auth_login_lead()}</p>
      </div>
      {verified ? (
        <p
          role="status"
          className="rounded-lg border border-success/40 bg-success/10 px-3 py-2 text-sm text-success"
        >
          {m.auth_verified_banner()}
        </p>
      ) : null}
      <FormError message={error} />
      <Field
        label={m.auth_identifier_label()}
        name="identifier"
        autoComplete="username"
        required
        value={identifier}
        onChange={(event) => {
          setIdentifier(event.target.value);
        }}
      />
      <Field
        label={m.auth_password_label()}
        name="password"
        type="password"
        autoComplete="current-password"
        required
        value={password}
        onChange={(event) => {
          setPassword(event.target.value);
        }}
      />
      <Link
        to="/recover"
        className="-mt-2 self-end text-sm text-primary hover:underline"
      >
        {m.auth_forgot_link()}
      </Link>
      <Button
        type="submit"
        disabled={busy}
        className="h-10"
      >
        {busy ? m.auth_logging_in() : m.auth_login_submit()}
      </Button>
    </form>
  );
}
