import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { useState } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router";
import { z } from "zod";

import { useAccount, useAuthActions } from "~/entities/account";
import {
  AuthIntro,
  FormError,
  authErrorReason,
  authLink,
  describeAuthError,
  identifierField,
  isUnverified,
} from "~/features/auth-forms";
import { useCapture } from "~/shared/analytics";
import { m } from "~/shared/i18n";
import { AppLink } from "~/shared/ui/components/app-link";
import { ValidatedCheckbox } from "~/shared/ui/components/ValidatedCheckbox";
import { ValidatedInput } from "~/shared/ui/components/ValidatedInput";
import { Button } from "~/shared/ui/primitives/button";
import { Spinner } from "~/shared/ui/primitives/spinner";
import { pageMeta } from "~/shared/lib/page-meta";

const schema = z.object({
  identifier: identifierField,
  password: z.string().min(1, { error: () => m.auth_error_required() }),
  remember: z.boolean(),
});

type Values = z.infer<typeof schema>;

function LoginForm({ verified }: { verified: boolean }) {
  const { logIn } = useAuthActions();
  const navigate = useNavigate();
  const capture = useCapture();
  const [error, setError] = useState<string>();
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { identifier: "", password: "", remember: true },
  });
  const { handleSubmit } = form;
  const { isSubmitting } = form.formState;

  const submit = handleSubmit(async ({ identifier, password, remember }) => {
    setError(undefined);

    try {
      await logIn(identifier, password, remember);
      await navigate("/");
    } catch (failure: unknown) {
      capture("auth:session_start_fail", { reason: authErrorReason(failure) });

      if (isUnverified(failure) && identifier.includes("@")) {
        await navigate(`/auth/verify?email=${identifier}`);
      } else {
        setError(describeAuthError(failure));
      }
    }
  });

  return (
    <form
      onSubmit={(event) => void submit(event)}
      noValidate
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

      <ValidatedInput
        form={form}
        name="identifier"
        inputClassName="ph-no-capture"
        label={m.auth_identifier_label()}
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        autoFocus
      />

      <ValidatedInput
        form={form}
        name="password"
        type="password"
        label={m.auth_password_label()}
        autoComplete="current-password"
        labelAside={
          <AppLink
            to="/auth/recover"
            className={authLink}
          >
            {m.auth_forgot_link()}
          </AppLink>
        }
      />
      
      <ValidatedCheckbox
        form={form}
        name="remember"
      >
        {m.auth_remember_label()}
      </ValidatedCheckbox>

      <Button
        type="submit"
        size="lg"
        disabled={isSubmitting}
        aria-busy={isSubmitting || undefined}
      >
        {isSubmitting ? <Spinner aria-hidden /> : null}
        {m.auth_login_submit()}
      </Button>
    </form>
  );
}

// oxlint-disable-next-line react/only-export-components -- `meta` is a React Router route module export
export const meta = () => pageMeta(m.meta_login(), { description: m.seo_login_description() });

export default function LoginPage() {
  const { account } = useAccount();
  const [params] = useSearchParams();

  if (account !== null) {
    return (
      <Navigate
        to="/"
        replace
      />
    );
  }

  return <LoginForm verified={params.get("verified") === "1"} />;
}
