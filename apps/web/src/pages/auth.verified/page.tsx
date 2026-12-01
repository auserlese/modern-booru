import { useEffect } from "react";
import { Navigate, useSearchParams } from "react-router";

import { useAuthActions } from "~/entities/account";
import { AuthDone, AuthIntro } from "~/features/auth-forms";
import { m } from "~/shared/i18n";
import { AppLink } from "~/shared/ui/components/app-link";
import { Button } from "~/shared/ui/primitives/button";
import { pageMeta } from "~/shared/lib/page-meta";

// oxlint-disable-next-line react/only-export-components -- `meta` is a React Router route module export
export const meta = () => pageMeta(m.meta_verified(), { noindex: true });

export default function VerifiedPage() {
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
        to="/auth/verify"
        replace
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <AuthDone />

      <AuthIntro title={m.auth_verified_title()}>{m.auth_verified_lead()}</AuthIntro>

      <Button
        size="lg"
        render={<AppLink to="/" />}
      >
        {m.auth_verified_continue()}
      </Button>

    </div>
  );
}
