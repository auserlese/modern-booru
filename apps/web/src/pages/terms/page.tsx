import { LegalPage } from "~/widgets/legal-page";
import { m } from "~/shared/i18n";
import { pageMeta } from "~/shared/lib/page-meta";

// oxlint-disable-next-line react/only-export-components -- `meta` is a React Router route module export
export const meta = () => pageMeta(m.legal_terms_title());

export default function TermsPage() {
  return <LegalPage page="terms" />;
}
