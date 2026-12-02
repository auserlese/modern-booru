import {
  LuArrowRight,
  LuEyeOff,
  LuHandshake,
  LuKeyRound,
  LuServerCog,
  LuSparkles,
  LuZap,
} from "react-icons/lu";
import type { IconType } from "react-icons";

import { m } from "~/shared/i18n";
import { AppLink } from "~/shared/ui/components/app-link";
import { pageMeta } from "~/shared/lib/page-meta";

const SOURCES = ["Danbooru", "Gelbooru", "e621", "yande.re", "Safebooru", "Konachan"];

const PRINCIPLES: { icon: IconType; title: () => string; body: () => string }[] = [
  { icon: LuZap, title: m.about_p5_title, body: m.about_p5_body },
  { icon: LuEyeOff, title: m.about_p1_title, body: m.about_p1_body },
  { icon: LuKeyRound, title: m.about_p2_title, body: m.about_p2_body },
  { icon: LuSparkles, title: m.about_p3_title, body: m.about_p3_body },
  { icon: LuServerCog, title: m.about_p6_title, body: m.about_p6_body },
  { icon: LuHandshake, title: m.about_p4_title, body: m.about_p4_body },
];

const REPO_URL = "https://github.com/auserlese/modern-booru";

/** What Unibooru is and why it exists. Static, reachable from the account menu and the header. */
// oxlint-disable-next-line react/only-export-components -- `meta` is a React Router route module export
export const meta = () => pageMeta(m.about_title(), { description: m.seo_about_description() });

export default function AboutPage() {
  return (
    <div className="relative overflow-x-clip">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[640px]"
        style={{
          background:
            "radial-gradient(ellipse 60% 100% at 50% 0%, color-mix(in oklab, var(--primary) 22%, transparent), transparent 70%)",
        }}
      />
      <div className="relative mx-auto flex min-h-dvh max-w-[880px] flex-col gap-14 px-6 py-8">
        <header className="flex items-center justify-between">
          <AppLink
            to="/"
            className="rounded-sm text-[15px] font-semibold tracking-[0.02em] lowercase outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {m.app_name()}
          </AppLink>
        </header>

        <main className="flex flex-col gap-16">
          <section
            aria-labelledby="about-headline"
            className="flex flex-col gap-6 pt-6 pb-2"
          >
            <p className="text-xs font-semibold tracking-[0.14em] text-primary uppercase">
              {m.about_eyebrow()}
            </p>
            <h1
              id="about-headline"
              className="max-w-[16ch] text-[clamp(2.25rem,7vw,4rem)] leading-[1.02] font-semibold tracking-[-0.03em] text-balance"
            >
              {m.about_headline()}
            </h1>
            <p className="max-w-[56ch] text-base leading-relaxed text-pretty text-muted-foreground">
              {m.about_lead()}
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <AppLink
                to="/"
                className="inline-flex h-10 items-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground outline-none hover:brightness-110 focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                {m.about_cta_browse()}
                <LuArrowRight aria-hidden />
              </AppLink>
              <a
                href={REPO_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-10 items-center rounded-full border px-5 text-sm text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                {m.about_cta_source()}
              </a>
            </div>
          </section>

          <section className="grid gap-6 md:grid-cols-[200px_1fr] md:gap-10">
            <h2 className="text-sm font-semibold tracking-[0.02em]">{m.about_why_title()}</h2>
            <p className="max-w-[62ch] text-[15px] leading-relaxed text-pretty text-muted-foreground">
              {m.about_why_body()}
            </p>
          </section>

          <section
            aria-labelledby="about-principles"
            className="flex flex-col gap-6"
          >
            <h2
              id="about-principles"
              className="text-sm font-semibold tracking-[0.02em]"
            >
              {m.about_principles_title()}
            </h2>
            <ul className="grid gap-px overflow-hidden rounded-[var(--radius-large)] border bg-border sm:grid-cols-2">
              {PRINCIPLES.map(({ icon: Icon, title, body }) => (
                <li
                  key={title()}
                  className="flex flex-col gap-2 bg-card p-5"
                >
                  <Icon
                    size={18}
                    className="text-primary"
                  />
                  <h3 className="text-[15px] font-semibold">{title()}</h3>
                  <p className="text-[13.5px] leading-relaxed text-pretty text-muted-foreground">
                    {body()}
                  </p>
                </li>
              ))}
            </ul>
          </section>

          <section className="grid gap-6 md:grid-cols-[200px_1fr] md:gap-10">
            <h2 className="text-sm font-semibold tracking-[0.02em]">{m.about_sources_title()}</h2>
            <div className="flex flex-col gap-4">
              <ul className="flex flex-wrap gap-2">
                {SOURCES.map((name) => (
                  <li
                    key={name}
                    className="rounded-full border px-3 py-1 text-[13px] text-foreground"
                  >
                    {name}
                  </li>
                ))}
              </ul>
              <p className="max-w-[62ch] text-[13.5px] leading-relaxed text-pretty text-muted-foreground">
                {m.about_sources_body()}
              </p>
            </div>
          </section>

          <section className="grid gap-6 md:grid-cols-[200px_1fr] md:gap-10">
            <h2 className="text-sm font-semibold tracking-[0.02em]">{m.about_open_title()}</h2>
            <p className="max-w-[62ch] text-[15px] leading-relaxed text-pretty text-muted-foreground">
              {m.about_open_body()}
            </p>
          </section>
        </main>

        <footer className="mt-auto border-t pt-6">
          <nav
            aria-label={m.about_links_label()}
            className="flex flex-wrap gap-x-6 gap-y-2 text-[13px] text-muted-foreground"
          >
            <AppLink
              to="/terms"
              className="rounded-sm hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              {m.about_terms_link()}
            </AppLink>
            <AppLink
              to="/rules"
              className="rounded-sm hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              {m.about_rules_link()}
            </AppLink>
            <AppLink
              to="/settings"
              className="rounded-sm hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              {m.about_settings_link()}
            </AppLink>
          </nav>
        </footer>
      </div>
    </div>
  );
}
