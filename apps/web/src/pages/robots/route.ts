import type { LoaderFunctionArgs } from "react-router";

import { siteOrigin } from "~/shared/lib/sitemap";

const PRIVATE_PATHS = [
  "/api/",
  "/img/",
  "/auth/",
  "/settings",
  "/following",
  "/collections",
  "/*/for-you",
  "/__manifest",
  "/*.data$",
];

/** Search and user-triggered fetchers surface pages in AI answers, so they get the same access as web search. */
const AI_SEARCH_AND_USER_AGENTS = [
  "OAI-SearchBot",
  "Claude-SearchBot",
  "PerplexityBot",
  "ChatGPT-User",
  "Claude-User",
  "Perplexity-User",
];

/** Training crawlers stay out: the images belong to the upstream boards and artists, not to this site. */
const AI_TRAINING_AGENTS = [
  "GPTBot",
  "ClaudeBot",
  "Claude-Web",
  "anthropic-ai",
  "Google-Extended",
  "Applebot-Extended",
  "CCBot",
  "Bytespider",
  "Amazonbot",
];

/** Sign in and sign up are public front doors a search engine may list, at `/login` and `/register`. The old `/auth/` addresses are carved out of the `/auth/` rule only so a crawler can read their redirect (the longer path wins). */
const PUBLIC_AUTH_PATHS = ["/login", "/register", "/auth/login", "/auth/register"];

const group = (agents: string[], rules: string[]) =>
  [...agents.map((agent) => `User-agent: ${agent}`), ...rules].join("\n");

/** A crawler obeys only its most specific group, so each allowed group repeats the private paths instead of inheriting from `*`. */
const ROBOTS = `${[
  group(
    ["*"],
    [
      "Allow: /",
      ...PRIVATE_PATHS.map((path) => `Disallow: ${path}`),
      ...PUBLIC_AUTH_PATHS.map((path) => `Allow: ${path}`),
    ]
  ),
  group(AI_SEARCH_AND_USER_AGENTS, [
    "Allow: /",
    ...PRIVATE_PATHS.map((path) => `Disallow: ${path}`),
    ...PUBLIC_AUTH_PATHS.map((path) => `Allow: ${path}`),
  ]),
  group(AI_TRAINING_AGENTS, ["Disallow: /"]),
].join("\n\n")}\n`;

/** Crawl rules per RFC 9309: public browse and post pages stay open, account pages and the API stay out. The sitemap is named so crawlers find it without being told. */
export function loader({ request }: LoaderFunctionArgs) {
  const sitemap = new URL("/sitemap.xml", siteOrigin(request)).href;

  return new Response(`${ROBOTS}\nSitemap: ${sitemap}\n`, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
