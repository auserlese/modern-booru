// Renders the For You and Following pages with a curated set of Posts and saves them as the pictures their
// signed-out and empty states show (public/showcase/*.webp). The pages are the real app: only the API answers that
// depend on an Account's history are replaced, so the pictures follow the UI when it changes. Rerun after a visual
// change to either page:
//
//   node apps/web/scripts/showcase-shots.mjs [origin]      (default http://localhost:5173, dev stack with Mailpit)
//
// It signs in a dev Account named "showcase", creating it through Mailpit the first time.

/* oxlint-disable no-await-in-loop -- Mailpit is polled, and the Sources are asked one request at a time on purpose. */

import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "playwright";

const ORIGIN = process.argv[2] ?? "http://localhost:5173";
const MAILPIT = process.env.MAILPIT_URL ?? "http://localhost:8025";
const OUT = fileURLToPath(new URL("../public/showcase/", import.meta.url));
const ACCOUNT = { username: "showcase", email: "showcase@unibooru.local", password: "showcase-shots-1" };
// Each page is shot at the width the empty state shows it at, so its text reads at the app's own size.
const SHOTS = [
  { name: "desktop", viewport: { width: 900, height: 860 }, widths: [900, 1800] },
  { name: "mobile", viewport: { width: 390, height: 620 }, widths: [390, 780] },
];

// Every Post is rated g, so the pictures hold under Safe mode. Ids are picked from these searches' first pages.
const FOR_YOU = {
  source: "danbooru",
  search: "scenery order:score",
  ids: [4000000, 4099094, 6810713, 3086542, 844355, 2495062, 5376080, 5513723, 3449681, 476954, 5997704, 5045770, 769829, 5513392, 3753513, 5697539],
  likes: ["scenery", "landscape", "cloud", "sky", "night", "city", "mountain", "outdoors"],
  dislikes: ["comic", "chibi"],
};

const FOLLOWING = {
  follows: [
    { source: "danbooru", q: "cirno" },
    { source: "konachan", q: "landscape" },
  ],
  // Newest first; the first seven are unseen.
  posts: [
    "konachan:411183",
    "danbooru:5649076",
    "konachan:401998",
    "konachan:401181",
    "danbooru:4658398",
    "konachan:399936",
    "konachan:398186",
    "danbooru:4245168",
    "konachan:400617",
    "danbooru:1535359",
    "konachan:396928",
    "konachan:397393",
  ],
  unseen: 7,
};

const assert = (condition, message) => {
  if (!condition) {
    throw new Error(message);
  }
};

async function mailedLink(email) {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const search = await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`)).json();
    const [latest] = search.messages ?? [];

    if (latest) {
      const message = await (await fetch(`${MAILPIT}/api/v1/message/${latest.ID}`)).json();
      const link = /https?:\/\/\S+verify-email\S+/.exec(message.Text)?.[0];

      if (link) {
        return link;
      }
    }

    await new Promise((resolve) => setTimeout(resolve, 500));
  }

  throw new Error(`no verification mail for ${email} in Mailpit (${MAILPIT})`);
}

async function signIn(request) {
  const login = () =>
    request.post(`${ORIGIN}/api/auth/sign-in/username`, {
      data: { username: ACCOUNT.username, password: ACCOUNT.password },
      headers: { origin: ORIGIN },
    });

  if ((await login()).ok()) {
    return;
  }

  const signUp = await request.post(`${ORIGIN}/api/auth/sign-up/email`, {
    data: { name: ACCOUNT.username, ...ACCOUNT, adultConfirmed: true, callbackURL: `${ORIGIN}/verified` },
    headers: { origin: ORIGIN },
  });

  assert(signUp.ok(), `sign-up answered ${signUp.status()}: ${await signUp.text()}`);

  const link = new URL(await mailedLink(ACCOUNT.email));
  const verified = await request.get(`${ORIGIN}${link.pathname}${link.search}`, { maxRedirects: 0 });

  assert([200, 302].includes(verified.status()), `verify answered ${verified.status()}`);
  assert((await login()).ok(), "signed in after verifying");
}

/** Public Post data, read as a visitor: a signed-in list leaves out the tag names the reasons are drawn from. */
async function getJson(path) {
  const response = await fetch(`${ORIGIN}/api${path}`);

  assert(response.ok, `${path} answered ${response.status}`);

  return response.json();
}

const tasteTag = (name, index, sign) => ({ name, category: "general", affinity: sign * (1 - index * 0.08), posts: 12 - index });

async function forYouData() {
  const page = await getJson(`/posts?source=${FOR_YOU.source}&limit=30&q=${encodeURIComponent(FOR_YOU.search)}`);
  const byId = new Map(page.items.map((post) => [post.id, post]));
  const items = FOR_YOU.ids.map((id) => byId.get(`${FOR_YOU.source}:${id}`)).filter(Boolean);

  assert(items.length >= 12, `only ${items.length} of the For You Posts came back; pick new ids from "${FOR_YOU.search}"`);

  // The rarer of a Post's liked tags say more about why it was picked, so they lead its badge.
  const spread = (tag) => items.filter((post) => post.tagNames?.includes(tag)).length;
  const why = Object.fromEntries(
    items.map((post, index) => {
      const because = FOR_YOU.likes
        .filter((tag) => post.tagNames?.includes(tag))
        .toSorted((a, b) => spread(a) - spread(b))
        .slice(0, 2);

      return [post.id, { because, explore: because.length === 0 || index === 6 }];
    })
  );

  return {
    feed: { items, nextCursor: null, tagCounts: [], why, ready: true, hidden: 0 },
    taste: {
      liked: 24,
      disliked: 3,
      ready: true,
      likes: FOR_YOU.likes.map((name, index) => tasteTag(name, index, 1)),
      dislikes: FOR_YOU.dislikes.map((name, index) => tasteTag(name, index, -1)),
      leaders: { artist: [], voiceActor: [], character: [], copyright: [], general: [] },
      pairs: [],
      favorites: 24,
      upVotes: 24,
      since: null,
      mix: { artist: 0, character: 0, copyright: 0, general: 1 },
      focus: 0.5,
      rising: [],
      recentLiked: 0,
      shelf: [],
      covers: {},
      recent: [],
    },
  };
}

async function followingData() {
  const posts = [];

  // One at a time: the Sources' request budget turns a burst away.
  for (const id of FOLLOWING.posts) {
    posts.push(await getJson(`/posts/${id}`));
  }

  const now = new Date().toISOString();
  const follows = FOLLOWING.follows.map((follow, index) => ({
    id: `00000000-0000-4000-8000-00000000000${index}`,
    source: follow.source,
    kind: "tag",
    q: follow.q,
    raw: false,
    key: `${follow.source}:${follow.q}`,
    state: "ok",
    polledAt: now,
    createdAt: now,
  }));

  return {
    follows: { items: follows },
    summary: { newCount: FOLLOWING.unseen, followCount: follows.length },
    feed: {
      items: posts.map((post, index) => ({ post, new: index < FOLLOWING.unseen })),
      nextCursor: null,
      hidden: 0,
    },
  };
}

const json = (body) => ({ status: 200, contentType: "application/json", body: JSON.stringify(body) });

async function settle(page) {
  await page.waitForLoadState("networkidle");
  await page.waitForFunction(() => [...document.querySelectorAll("main img")].every((img) => img.complete));
  // Fades into the loaded images end before the capture.
  await page.waitForTimeout(600);
}

async function capture(page, name, shot, work) {
  const png = join(work, `${name}-${shot.name}.png`);
  const main = await page.locator("main").boundingBox();

  // The phone's tab bar is fixed over the bottom of the page; the picture is of the page alone.
  const hideTabs = await page.addStyleTag({ content: `nav[aria-label="Sections"] { display: none !important; }` });

  await page.mouse.move(0, 0);
  await page.waitForTimeout(400);
  await page.screenshot({
    path: png,
    clip: { x: 0, y: main.y, width: shot.viewport.width, height: shot.viewport.height - main.y },
  });
  await hideTabs.evaluate((node) => node.remove());

  for (const width of shot.widths) {
    execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-i", png, "-vf", `scale=${width}:-1:flags=lanczos`, "-quality", "78", join(OUT, `${name}-${shot.name}-${width}.webp`)]);
  }

  console.log(`saved ${name} ${shot.name} at ${shot.widths.join(", ")} px`);
}

async function shoot(browser, shot, data, storageState, work) {
  const context = await browser.newContext({ viewport: shot.viewport, deviceScaleFactor: 2, colorScheme: "dark", storageState });
  const page = await context.newPage();

  await page.route("**/api/for-you/seen", (route) => route.fulfill({ status: 204 }));
  await page.route("**/api/for-you?**", (route) => route.fulfill(json(data.forYou.feed)));
  await page.route("**/api/taste?**", (route) => route.fulfill(json(data.forYou.taste)));
  await page.route("**/api/follows", (route) => route.fulfill(json(data.following.follows)));
  await page.route("**/api/feed/summary", (route) => route.fulfill(json(data.following.summary)));
  await page.route("**/api/feed?**", (route) => route.fulfill(json(data.following.feed)));

  // The pages are opened by client navigation, so their data comes through the browser (and the routes above),
  // not from the server render.
  await page.goto(`${ORIGIN}/`);
  await page.waitForLoadState("networkidle");

  await page.getByRole("link", { name: "For You", exact: true }).first().click();
  await page.waitForURL(/\/for-you/);
  await page.getByTestId("taste").waitFor();
  await settle(page);
  await capture(page, "for-you", shot, work);

  await page.getByRole("link", { name: /^Following/ }).first().click();
  await page.waitForURL(/\/following/);
  await page.getByTestId("feed").waitFor();
  await settle(page);
  await capture(page, "following", shot, work);
  await context.close();
}

const work = mkdtempSync(join(tmpdir(), "showcase-"));
const browser = await chromium.launch();

try {
  const auth = await browser.newContext();

  await signIn(auth.request);

  const storageState = await auth.storageState();
  const data = { forYou: await forYouData(), following: await followingData() };

  await auth.close();

  for (const shot of SHOTS) {
    await shoot(browser, shot, data, storageState, work);
  }
} finally {
  await browser.close();
  rmSync(work, { recursive: true, force: true });
}
