import { useState } from "react";
import { Link } from "react-router";

import { authApi } from "@/entities/account";
import { m } from "@/shared/i18n";
import { Button } from "@/shared/ui/primitives/button";

import { describeAuthError } from "../model/describe-auth-error";
import { Field } from "@/shared/ui/components/Field";
import { FormError } from "./FormError";

/** Asks for the address, then says the same thing whether or not an Account has it. */
export function RecoverForm() {
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState<string>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError(undefined);

    try {
      await authApi.requestReset(email.trim());
      setSentTo(email.trim());
    } catch (failure: unknown) {
      setError(describeAuthError(failure));
    } finally {
      setBusy(false);
    }
  };

  if (sentTo) {
    return (
      <div className="flex flex-col gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">{m.auth_recover_sent_title()}</h1>
          <p className="text-muted-foreground">{m.auth_recover_sent_lead({ email: sentTo })}</p>
        </div>
        <Link
          to="/login"
          className="text-sm text-primary hover:underline"
        >
          {m.auth_back_to_login()}
        </Link>
      </div>
    );
  }

  return (
    <form
      onSubmit={(event) => void submit(event)}
      className="flex flex-col gap-4"
    >
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">{m.auth_recover_title()}</h1>
        <p className="text-muted-foreground">{m.auth_recover_lead()}</p>
      </div>
      <FormError message={error} />
      <Field
        label={m.auth_email_label()}
        name="email"
        type="email"
        autoComplete="email"
        required
        value={email}
        onChange={(event) => {
          setEmail(event.target.value);
        }}
      />
      <Button
        type="submit"
        disabled={busy}
        className="h-10"
      >
        {busy ? m.auth_sending() : m.auth_recover_submit()}
      </Button>
      <Link
        to="/login"
        className="text-sm text-primary hover:underline"
      >
        {m.auth_back_to_login()}
      </Link>
    </form>
  );
}
