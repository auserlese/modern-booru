import { useEffect } from "react";
import { Navigate, useSearchParams } from "react-router";

import { useAccount, useAuthActions } from "@/entities/account";
import {
  LoginForm,
  RecoverForm,
  RegisterForm,
  ResetForm,
  VerifyInbox,
} from "@/features/auth-forms";
import { AuthDone, AuthIntro, authButton } from "@/features/auth-forms";
import { m } from "@/shared/i18n";

import { AuthShell } from "./AuthShell";
import { AppLink } from "@/shared/ui/components/app-link";

/** Someone who is already signed in has no use for the log in and sign up forms. */
function useBounceIfSignedIn() {
  const { account } = useAccount();

  return account !== null;
}

export function LoginPage() {
  const [params] = useSearchParams();

  if (useBounceIfSignedIn()) {
    return (
      <Navigate
        to="/"
        replace
      />
    );
  }

  return (
    <AuthShell tab="login">
      <LoginForm verified={params.get("verified") === "1"} />
    </AuthShell>
  );
}

export function RegisterPage() {
  if (useBounceIfSignedIn()) {
    return (
      <Navigate
        to="/"
        replace
      />
    );
  }

  return (
    <AuthShell tab="register">
      <RegisterForm />
    </AuthShell>
  );
}

export function VerifyPage() {
  const [params] = useSearchParams();

  return (
    <AuthShell>
      <VerifyInbox
        email={params.get("email") ?? ""}
        username={params.get("username") ?? ""}
      />
    </AuthShell>
  );
}

export function RecoverPage() {
  return (
    <AuthShell>
      <RecoverForm />
    </AuthShell>
  );
}

export function ResetPage() {
  const [params] = useSearchParams();
  const failed = params.get("error") !== null;

  return (
    <AuthShell>
      <ResetForm token={failed ? null : params.get("token")} />
    </AuthShell>
  );
}

/** Where the verification link lands. The API signed the person in on the way; pick that session up. */
export function VerifiedPage() {
  const { refresh } = useAuthActions();
  const [params] = useSearchParams();
  const invalid = params.get("error") !== null;

  useEffect(() => {
    if (!invalid) {
      void refresh();
    }
  }, [invalid, refresh]);

  if (invalid) {
    return (
      <Navigate
        to="/verify"
        replace
      />
    );
  }

  return (
    <AuthShell>
      <div className="flex flex-col gap-4">
        <AuthDone />
        <AuthIntro title={m.auth_verified_title()}>{m.auth_verified_lead()}</AuthIntro>
        <AppLink
          to="/"
          className={authButton()}
        >
          {m.auth_verified_continue()}
        </AppLink>
      </div>
    </AuthShell>
  );
}
