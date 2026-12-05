import { LegalPage } from "~/widgets/legal-page";
import { m } from "~/shared/i18n";
import { pageMeta } from "~/shared/lib/page-meta";

// oxlint-disable-next-line react/only-export-components -- `meta` is a React Router route module export
export const meta = () =>
  pageMeta(m.legal_rules_title(), { description: m.seo_rules_description() });

export default function RulesPage() {
  return <LegalPage page="rules" />;
}
