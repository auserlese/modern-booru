import { m } from "@/shared/i18n";
import { AppLink } from "@/shared/ui/components/app-link";

type Section = { title: string; body: string };

const PAGES = {
  terms: () => ({
    title: m.legal_terms_title(),
    lead: m.legal_terms_lead(),
    sections: [
      { title: m.legal_terms_age_title(), body: m.legal_terms_age_body() },
      { title: m.legal_terms_account_title(), body: m.legal_terms_account_body() },
      { title: m.legal_terms_content_title(), body: m.legal_terms_content_body() },
      { title: m.legal_terms_warranty_title(), body: m.legal_terms_warranty_body() },
    ] satisfies Section[],
  }),
  rules: () => ({
    title: m.legal_rules_title(),
    lead: m.legal_rules_lead(),
    sections: [
      { title: m.legal_rules_respect_title(), body: m.legal_rules_respect_body() },
      { title: m.legal_rules_law_title(), body: m.legal_rules_law_body() },
      { title: m.legal_rules_sources_title(), body: m.legal_rules_sources_body() },
      { title: m.legal_rules_safe_title(), body: m.legal_rules_safe_body() },
    ] satisfies Section[],
  }),
};

/** The instance's Terms or Rules: short static text, reachable from the sign up checkbox. */
export function LegalPage({ page }: { page: keyof typeof PAGES }) {
  const { title, lead, sections } = PAGES[page]();

  return (
    <div className="mx-auto flex min-h-dvh max-w-[640px] flex-col gap-8 px-6 py-8">
      <div className="flex items-center">
        <AppLink
          to="/"
          className="text-[15px] font-semibold tracking-[0.02em] lowercase"
        >
          {m.app_name()}
        </AppLink>
      </div>
      <main className="flex flex-col gap-6">
        <div>
          <h1 className="mb-1.5 text-2xl font-semibold tracking-[-0.015em]">{title}</h1>
          <p className="text-[13.5px] text-pretty text-muted-foreground">{lead}</p>
        </div>
        {sections.map((section) => (
          <section
            key={section.title}
            className="flex flex-col gap-1.5"
          >
            <h2 className="text-[15px] font-semibold">{section.title}</h2>
            <p className="text-[13.5px] leading-relaxed text-pretty text-muted-foreground">
              {section.body}
            </p>
          </section>
        ))}
      </main>
    </div>
  );
}

export const TermsPage = () => <LegalPage page="terms" />;
export const RulesPage = () => <LegalPage page="rules" />;
