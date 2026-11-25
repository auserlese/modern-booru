import { useState } from "react";

import { authApi } from "@/entities/account";
import { m } from "@/shared/i18n";

import { describeAuthError } from "../model/describe-auth-error";
import { maskEmail } from "../model/mask-email";
import { useCountdown } from "../model/use-countdown";
import { AuthBack, AuthButton, AuthField, AuthFoot, AuthIntro } from "./AuthParts";
import { Emphasis } from "./Emphasis";
import { FormError } from "./FormError";
import { AppLink } from "@/shared/ui/components/app-link";

/** Asks for the address, then says the same thing whether or not an Account has it. */
export function RecoverForm() {
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState<string>();
  const [resent, setResent] = useState(false);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const { seconds, restart } = useCountdown();

  const send = async (address: string) => {
    setBusy(true);
    setError(undefined);

    try {
      await authApi.requestReset(address);
      setSentTo(address);
      restart();

      return true;
    } catch (failure: unknown) {
      setError(describeAuthError(failure));

      return false;
    } finally {
      setBusy(false);
    }
  };

  if (sentTo) {
    return (
      <div className="flex flex-col gap-4">
        <AuthIntro title={m.auth_recover_sent_title()}>
          <Emphasis text={m.auth_recover_sent_lead({ email: maskEmail(sentTo) })} />
        </AuthIntro>
        <FormError message={error} />
        {resent ? (
          <p
            role="status"
            className="text-[13px] text-success"
          >
            {m.auth_verify_resent()}
          </p>
        ) : null}
        <AuthButton
          type="button"
          variant="ghost"
          busy={busy}
          disabled={seconds > 0}
          onClick={() => {
            void send(sentTo).then(setResent);
          }}
        >
          {seconds > 0 ? m.auth_resend_in({ seconds }) : m.auth_resend()}
        </AuthButton>
        <AuthFoot>
          {m.auth_recover_remembered()} <AppLink to="/login">{m.auth_back_to_login()}</AppLink>
        </AuthFoot>
      </div>
    );
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void send(email.trim());
      }}
      className="flex flex-col gap-4"
    >
      <AuthBack to="/login">{m.auth_login_submit()}</AuthBack>
      <AuthIntro title={m.auth_recover_title()}>{m.auth_recover_lead()}</AuthIntro>
      <FormError message={error} />
      <AuthField
        label={m.auth_email_label()}
        name="email"
        type="email"
        autoComplete="email"
        autoFocus
        required
        value={email}
        onChange={(event) => {
          setEmail(event.target.value);
        }}
      />
      <AuthButton busy={busy}>{m.auth_recover_submit()}</AuthButton>
    </form>
  );
}
