import { useState } from "react";

import { authApi } from "@/entities/account";
import { m } from "@/shared/i18n";

import { describeAuthError } from "../model/describe-auth-error";
import { maskEmail } from "../model/mask-email";
import { useCountdown } from "../model/use-countdown";
import { AuthButton, AuthFoot, AuthIntro } from "./AuthParts";
import { Emphasis } from "./Emphasis";
import { FormError } from "./FormError";
import { AppLink } from "@/shared/ui/components/app-link";

/**
 * Waits for the emailed link. Resending is allowed again after a countdown, so it cannot be spammed. The address
 * is shown masked, and the username (when the sign up passed it along) says which Account the link finishes.
 */
export function VerifyInbox({ email, username }: { email: string; username: string }) {
  const { seconds, restart } = useCountdown();
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  const resend = async () => {
    setError(undefined);
    setBusy(true);

    try {
      await authApi.resendVerification(email);
      setSent(true);
      restart();
    } catch (failure: unknown) {
      setError(describeAuthError(failure));
    } finally {
      setBusy(false);
    }
  };

  const masked = maskEmail(email);

  return (
    <div className="flex flex-col gap-4">
      <AuthIntro
        title={m.auth_verify_title()}
        step={m.auth_verify_step()}
      >
        <Emphasis
          text={
            !email
              ? m.auth_verify_lead_generic()
              : username
                ? m.auth_verify_lead({ email: masked, username })
                : m.auth_verify_lead_account({ email: masked })
          }
        />
      </AuthIntro>
      <FormError message={error} />
      {sent ? (
        <p
          role="status"
          className="text-[13px] text-success"
        >
          {m.auth_verify_resent()}
        </p>
      ) : null}
      {email ? (
        <AuthButton
          type="button"
          variant="ghost"
          busy={busy}
          disabled={seconds > 0}
          onClick={() => void resend()}
        >
          {seconds > 0 ? m.auth_resend_in({ seconds }) : m.auth_resend()}
        </AuthButton>
      ) : null}
      <AuthFoot>
        {m.auth_verify_wrong()} <AppLink to="/register">{m.auth_verify_edit()}</AppLink>
      </AuthFoot>
    </div>
  );
}
