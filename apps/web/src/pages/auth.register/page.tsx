import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { Navigate, useLocation, useNavigate } from "react-router";
import { LuShieldCheck } from "react-icons/lu";
import { z } from "zod";

import { useAccount, usePreferences, useSignUp } from "~/entities/account";
import {
  StrengthMeter,
  authErrorReason,
  describeAuthError,
  emailField,
  newPasswordSchema,
  usernameField,
} from "~/features/auth-forms";
import { useCapture } from "~/shared/analytics";
import { m } from "~/shared/i18n";
import { AppLink } from "~/shared/ui/components/app-link";
import { ValidatedCheckbox } from "~/shared/ui/components/ValidatedCheckbox";
import { ValidatedInput } from "~/shared/ui/components/ValidatedInput";
import { Button } from "~/shared/ui/primitives/button";
import { Spinner } from "~/shared/ui/primitives/spinner";
import { pageMeta } from "~/shared/lib/page-meta";
import { readReturnTo } from "~/shared/lib/return-to";

const schema = z
  .object({
    username: usernameField,
    email: emailField,
    adult: z.literal(true, { error: () => m.auth_error_required() }),
  })
  .and(newPasswordSchema);

type Values = z.input<typeof schema>;

/** Where the visitor was when something sent them to sign up: a post (a vote or a follow gate), the settings, or nowhere in particular. */
function signupEntry(from: string): string {
  if (from === "/") {
    return "direct";
  }

  if (from.includes("/posts/")) {
    return "gate_post";
  }

  if (from.startsWith("/settings")) {
    return "gate_settings";
  }

  return from.startsWith("/following") || from.includes("/for-you") ? "gate_feed" : "gate_other";
}

function RegisterForm() {
  const navigate = useNavigate();
  const capture = useCapture();
  const { search } = useLocation();
  const [error, setError] = useState<string>();
  const signUp = useSignUp();
  const { safeModeEnforced } = usePreferences();
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { username: "", email: "", password: "", confirm: "" },
  });
  const { handleSubmit, control } = form;
  const { isSubmitting } = form.formState;
  const typed = useWatch({ control, name: "password" });

  // The step before the form: where the visitor came from says which gate (a vote, a follow) sent them here.
  useEffect(() => {
    capture("auth:account_create_start", { entry: signupEntry(readReturnTo(search)) });
    // Once per visit to the form: a later change to the address is not another start.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [capture]);

  const submit = handleSubmit(async ({ username, email, password }) => {
    setError(undefined);

    try {
      await signUp.mutateAsync({ username, email, password });
      capture("auth:account_create", { signup_method: "email" });
      await navigate(`/auth/verify?email=${email}&username=${username}`);
    } catch (failure: unknown) {
      capture("auth:account_create_fail", { reason: authErrorReason(failure) });
      setError(describeAuthError(failure));
    }
  });

  return (
    <form
      onSubmit={(event) => void submit(event)}
      noValidate
      className="flex flex-col gap-4"
    >
      <div>
        <h1 className="mb-1.5 text-2xl font-semibold tracking-[-0.015em]">
          {m.auth_register_title()}
        </h1>
        <p className="text-[13.5px] leading-normal text-pretty text-muted-foreground">
          {m.auth_register_lead()}
        </p>
      </div>

      {error ? (
        <p
          role="alert"
          className="rounded-lg border border-destructive bg-destructive/8 px-3 py-2.5 text-[13px] text-destructive"
        >
          {error}
        </p>
      ) : null}

      <ValidatedInput
        form={form}
        name="username"
        inputClassName="ph-no-capture"
        label={m.auth_username_label()}
        autoCapitalize="none"
        spellCheck={false}
        autoFocus
      />

      <ValidatedInput
        form={form}
        name="email"
        inputClassName="ph-no-capture"
        type="email"
        label={m.auth_email_label()}
        hint={m.auth_email_hint()}
      />

      <ValidatedInput
        form={form}
        name="password"
        type="password"
        label={m.auth_password_label()}
        autoComplete="new-password"
      />

      <StrengthMeter password={typed} />

      <ValidatedInput
        form={form}
        name="confirm"
        type="password"
        label={m.auth_confirm_label()}
        autoComplete="new-password"
      />

      {safeModeEnforced ? (
        <p className="flex items-start gap-2 rounded-lg border bg-card px-3 py-2.5 text-[13px] leading-normal text-muted-foreground">
          <LuShieldCheck
            size={16}
            aria-hidden
            className="mt-0.5 shrink-0"
          />
          {m.auth_no_adult_unlock()}
        </p>
      ) : null}

      <ValidatedCheckbox
        form={form}
        name="adult"
      >
        {m.auth_adult_prefix()}

        <AppLink
          to="/terms"
          target="_blank"
          className="text-foreground underline underline-offset-2"
        >
          {m.auth_terms_link()}
        </AppLink>

        {m.auth_adult_and()}

        <AppLink
          to="/rules"
          target="_blank"
          className="text-foreground underline underline-offset-2"
        >
          {m.auth_rules_link()}
        </AppLink>
      </ValidatedCheckbox>

      <Button
        type="submit"
        size="lg"
        disabled={isSubmitting}
        aria-busy={isSubmitting || undefined}
      >
        {isSubmitting ? <Spinner aria-hidden /> : null}
        {m.auth_register_submit()}
      </Button>
    </form>
  );
}

/** Someone who is already signed in has no use for the sign up form. */
// oxlint-disable-next-line react/only-export-components -- `meta` is a React Router route module export
export const meta = () =>
  pageMeta(m.meta_register(), { description: m.seo_register_description() });

export default function RegisterPage() {
  const { account } = useAccount();

  if (account !== null) {
    return (
      <Navigate
        to="/"
        replace
      />
    );
  }

  return <RegisterForm />;
}
