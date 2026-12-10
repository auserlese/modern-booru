import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { useRequestPasswordReset } from "~/entities/account";
import { useCapture } from "~/shared/analytics";
import { m } from "~/shared/i18n";
import { AppLink } from "~/shared/ui/components/app-link";
import { ValidatedInput } from "~/shared/ui/components/ValidatedInput";
import { Button } from "~/shared/ui/primitives/button";
import { Spinner } from "~/shared/ui/primitives/spinner";
import {
  AuthBack,
  AuthFoot,
  AuthIntro,
  Emphasis,
  FormError,
  describeAuthError,
  emailField,
  maskEmail,
  useCountdown,
} from "~/features/auth-forms";
import { pageMeta } from "~/shared/lib/page-meta";

const schema = z.object({ email: emailField });

// oxlint-disable-next-line react/only-export-components -- `meta` is a React Router route module export
export const meta = () => pageMeta(m.meta_recover(), { noindex: true });

export default function RecoverPage() {
  const [sentTo, setSentTo] = useState<string>();
  const [resent, setResent] = useState(false);
  const [error, setError] = useState<string>();
  const requestReset = useRequestPasswordReset();
  const busy = requestReset.isPending;
  const capture = useCapture();
  const form = useForm<z.input<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { email: "" },
  });
  const { handleSubmit } = form;
  const { seconds, restart } = useCountdown();

  const send = async (address: string) => {
    setError(undefined);

    try {
      await requestReset.mutateAsync(address);
      capture("auth:password_reset_request_submit");
      setSentTo(address);
      restart();

      return true;
    } catch (failure: unknown) {
      setError(describeAuthError(failure));

      return false;
    }
  };

  if (sentTo) {
    return (
      <div className="flex flex-col gap-4">
        <AuthIntro title={m.auth_recover_sent_title()}>
          <span className="ph-no-capture">
            <Emphasis text={m.auth_recover_sent_lead({ email: maskEmail(sentTo) })} />
          </span>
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
        <Button
          type="button"
          variant="outline"
          size="lg"
          disabled={busy || seconds > 0}
          aria-busy={busy || undefined}
          onClick={() => {
            void send(sentTo).then(setResent);
          }}
        >
          {busy ? <Spinner aria-hidden /> : null}
          {seconds > 0 ? m.auth_resend_in({ seconds }) : m.auth_resend()}
        </Button>
        <AuthFoot>
          {m.auth_recover_remembered()} <AppLink to="/login">{m.auth_back_to_login()}</AppLink>
        </AuthFoot>
      </div>
    );
  }

  return (
    <form
      onSubmit={(event) => void handleSubmit(({ email }) => send(email))(event)}
      noValidate
      className="flex flex-col gap-4"
    >
      <AuthBack to="/login">{m.auth_login_submit()}</AuthBack>
      <AuthIntro title={m.auth_recover_title()}>{m.auth_recover_lead()}</AuthIntro>
      <FormError message={error} />
      <ValidatedInput
        form={form}
        name="email"
        inputClassName="ph-no-capture"
        type="email"
        label={m.auth_email_label()}
        autoComplete="email"
        autoFocus
      />
      <Button
        type="submit"
        size="lg"
        disabled={busy}
        aria-busy={busy || undefined}
      >
        {busy ? <Spinner aria-hidden /> : null}
        {m.auth_recover_submit()}
      </Button>
    </form>
  );
}
