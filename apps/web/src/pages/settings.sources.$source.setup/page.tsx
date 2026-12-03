import { useQuery } from "@tanstack/react-query";
import { LuArrowLeft } from "react-icons/lu";
import { useNavigate, useParams } from "react-router";
import { toast } from "sonner";

import { useAccount } from "~/entities/account";
import { historyQuery } from "~/entities/history";
import { SourceMark } from "~/entities/source";
import { HistorySetup } from "~/features/history-setup";
import { useSourceRows } from "~/features/source-keys";
import { m } from "~/shared/i18n";
import { forYouHref, isSourceId } from "~/shared/lib/routes";
import { AppLink } from "~/shared/ui/components/app-link";
import { EmptyState } from "~/shared/ui/components/EmptyState";
import { Spinner } from "~/shared/ui/components/Spinner";
import { buttonVariants } from "~/shared/ui/primitives/button";
import type { MetaFunction } from "react-router";
import { pageMeta } from "~/shared/lib/page-meta";

const SOURCES_PATH = "/settings/sources";

/** Settings › Sources › one Source › Set up: the guided import of that Source's history into For You. */
// oxlint-disable-next-line react/only-export-components -- `meta` is a React Router route module export
export const meta: MetaFunction = ({ params }) =>
  pageMeta(m.meta_setup({ source: params.source ?? "" }), { noindex: true });

export default function HistorySetupPage() {
  const params = useParams();
  const navigate = useNavigate();
  const { account, isPending: accountPending } = useAccount();
  const { rows, isPending } = useSourceRows();
  const history = useQuery(historyQuery);
  const row = isSourceId(params.source)
    ? rows.find((item) => item.source.id === params.source)
    : undefined;

  if (isPending || accountPending) {
    return <Spinner label={m.grid_loading()} />;
  }

  if (!row) {
    return (
      <EmptyState
        title={m.history_missing_title()}
        body={m.history_missing_body()}
      />
    );
  }

  const { source, credential } = row;
  // Until the import's state arrives the page promises nothing it might not deliver.
  const canImport =
    (history.data?.items.find((item) => item.source === source.id)?.kinds.length ?? 0) > 0;

  return (
    <div className="flex flex-col gap-4">
      <AppLink
        to={SOURCES_PATH}
        className="-mb-1 inline-flex w-fit items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
      >
        <LuArrowLeft />
        {m.history_setup_back()}
      </AppLink>
      <div className="flex items-center gap-3">
        <SourceMark
          id={source.id}
          name={source.name}
        />
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-medium">
            {canImport
              ? m.history_setup_title({ source: source.name })
              : m.history_setup_title_key({ source: source.name })}
          </h2>
        </div>
      </div>
      {account ? (
        <HistorySetup
          source={source}
          connected={credential !== undefined}
          onCancel={() => {
            void navigate(SOURCES_PATH);
          }}
          onConnectedOnly={() => {
            toast.success(m.history_connected_toast({ source: source.name }));
            void navigate(SOURCES_PATH);
          }}
          onCanceled={() => {
            toast(m.history_canceled_toast({ source: source.name }));
            void navigate(SOURCES_PATH);
          }}
          onFinish={() => {
            toast.success(m.history_done_toast({ source: source.name }));
            void navigate(forYouHref(source.id));
          }}
        />
      ) : (
        <div className="flex flex-col items-start gap-3">
          <p className="text-sm text-muted-foreground">{m.history_login_body()}</p>
          <AppLink
            to="/login"
            className={buttonVariants({ size: "sm" })}
          >
            {m.user_login()}
          </AppLink>
        </div>
      )}
    </div>
  );
}
