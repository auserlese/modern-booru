import { useSearchParams } from "react-router";
import { useState } from "react";
import { useResendVerification } from "~/entities/account";
import { m } from "~/shared/i18n";
import { AppLink } from "~/shared/ui/components/app-link";
import { Button } from "~/shared/ui/primitives/button";
import { Spinner } from "~/shared/ui/primitives/spinner";
import {
  AuthFoot,
  AuthIntro,
  Emphasis,
  FormError,
  describeAuthError,
  maskEmail,
  useCountdown,
} from "~/features/auth-forms";
import { pageMeta } from "~/shared/lib/page-meta";

function VerifyInbox({ email, username }: { email: string; username: string }) {
  const { seconds, restart } = useCountdown();
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string>();
  const resendVerification = useResendVerification();
  const busy = resendVerification.isPending;

  const resend = async () => {
    setError(undefined);

    try {
      await resendVerification.mutateAsync(email);
      setSent(true);
      restart();
    } catch (failure: unknown) {
      setError(describeAuthError(failure));
    }
  };

  const masked = maskEmail(email);

  return (
    <div className="flex flex-col gap-4">
      <AuthIntro
        title={m.auth_verify_title()}
        step={m.auth_verify_step()}
      >
        <span className="ph-no-capture">
          <Emphasis
            text={
              !email
                ? m.auth_verify_lead_generic()
                : username
                  ? m.auth_verify_lead({ email: masked, username })
                  : m.auth_verify_lead_account({ email: masked })
            }
          />
        </span>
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
        <Button
          type="button"
          variant="outline"
          size="lg"
          disabled={busy || seconds > 0}
          aria-busy={busy || undefined}
          onClick={() => void resend()}
        >
          {busy ? <Spinner aria-hidden /> : null}
          {seconds > 0 ? m.auth_resend_in({ seconds }) : m.auth_resend()}
        </Button>
      ) : null}

      <AuthFoot>
        {m.auth_verify_wrong()} <AppLink to="/register">{m.auth_verify_edit()}</AppLink>
      </AuthFoot>
    </div>
  );
}

// oxlint-disable-next-line react/only-export-components -- `meta` is a React Router route module export
export const meta = () => pageMeta(m.meta_verify(), { noindex: true });

export default function VerifyPage() {
  const [params] = useSearchParams();

  return (
    <VerifyInbox
      email={params.get("email") ?? ""}
      username={params.get("username") ?? ""}
    />
  );
}
