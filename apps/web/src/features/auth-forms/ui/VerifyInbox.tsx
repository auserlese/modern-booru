import { useEffect, useState } from "react";
import { Link } from "react-router";

import { authApi } from "@/entities/account";
import { m } from "@/shared/i18n";
import { Button } from "@/shared/ui/primitives/button";

import { describeAuthError } from "../model/describe-auth-error";
import { FormError } from "./FormError";

export const RESEND_SECONDS = 30;

/** Waits for the emailed link. Resending is allowed again after a countdown, so it cannot be spammed. */
export function VerifyInbox({ email }: { email: string }) {
  const [wait, setWait] = useState(RESEND_SECONDS);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    if (wait <= 0) {
      return undefined;
    }

    const timer = setTimeout(() => {
      setWait((seconds) => seconds - 1);
    }, 1000);

    return () => {
      clearTimeout(timer);
    };
  }, [wait]);

  const resend = async () => {
    setError(undefined);

    try {
      await authApi.resendVerification(email);
      setSent(true);
      setWait(RESEND_SECONDS);
    } catch (failure: unknown) {
      setError(describeAuthError(failure));
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">{m.auth_verify_title()}</h1>
        <p className="text-muted-foreground">
          {email ? m.auth_verify_lead({ email }) : m.auth_verify_lead_generic()}
        </p>
      </div>
      <FormError message={error} />
      {sent ? (
        <p
          role="status"
          className="text-sm text-success"
        >
          {m.auth_verify_resent()}
        </p>
      ) : null}
      {email ? (
        <Button
          variant="outline"
          className="h-10"
          disabled={wait > 0}
          onClick={() => void resend()}
        >
          {wait > 0 ? m.auth_resend_in({ seconds: wait }) : m.auth_resend()}
        </Button>
      ) : null}
      <Link
        to="/login"
        className="text-sm text-primary hover:underline"
      >
        {m.auth_back_to_login()}
      </Link>
    </div>
  );
}
