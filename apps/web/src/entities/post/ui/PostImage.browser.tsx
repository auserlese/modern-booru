import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { expect, test } from "vitest";
import { render } from "vitest-browser-react";

import type { Post } from "~/shared/api";

import { PostImage } from "./PostImage";
import { VideoPlayer } from "./VideoPlayer";

// Tiny valid 1x1 WebP data URI that decodes instantaneously in Chromium.
const TINY_WEBP = "data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=";

test("PostImage keeps a preview visible while a new target rendition is loading", async () => {
  const placeholder = { url: TINY_WEBP, width: 24, height: 16 };
  const thumb = [{ url: TINY_WEBP, width: 720, height: 480 }];

  const view = await render(
    <PostImage
      alt="Sample artwork"
      renditions={thumb}
      placeholder={placeholder}
      rating="g"
      sizes="800px"
      eager
    />
  );

  // Wait for the initial thumb to decode so `settled` is populated.
  await expect
    .poll(() => view.container.querySelector("picture img")?.getAttribute("class") ?? "")
    .toContain("opacity-100");

  // Upgrade to a non-existent path that stays incomplete while we inspect the DOM.
  await view.rerender(
    <PostImage
      alt="Sample artwork"
      renditions={[{ url: "/img/never-resolves-display.webp", width: 1920, height: 1280 }]}
      preview={{ url: "/img/never-resolves-sample.webp", width: 850, height: 567 }}
      placeholder={placeholder}
      rating="g"
      sizes="800px"
      eager
    />
  );

  await expect
    .poll(() => {
      const imgs = [...view.container.querySelectorAll("img")];
      const settledLayer = imgs.find(
        (img) => img.getAttribute("src") === TINY_WEBP && !img.className.includes("blur-xl")
      );
      const previewLayer = imgs.find(
        (img) => img.getAttribute("src") === "/img/never-resolves-sample.webp"
      );
      const mainImg = view.container.querySelector("picture img");

      return Boolean(settledLayer && previewLayer && mainImg?.className.includes("opacity-0"));
    })
    .toBe(true);
});

test("VideoPlayer does not mount a second video element when hovering the seek bar", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const post: Post = {
    id: "danbooru:42",
    source: "danbooru",
    sourceId: "42",
    rating: "g",
    createdAt: "2026-01-01T00:00:00.000Z",
    score: 1,
    favCount: 1,
    width: 1280,
    height: 720,
    kind: "video",
    tags: [],
    originUrl: null,
    pageUrl: "https://danbooru.donmai.us/posts/42",
    duration: 12,
    video: { mimeType: "video/mp4" },
    blacklistedBy: null,
    renditions: {
      thumb: [{ url: TINY_WEBP, width: 340, height: 191 }],
      display: [{ url: TINY_WEBP, width: 720, height: 405 }],
      displayAvif: null,
      poster: [{ url: TINY_WEBP, width: 720, height: 405 }],
      placeholder: { url: TINY_WEBP, width: 24, height: 14 },
    },
  };

  const view = await render(
    <QueryClientProvider client={client}>
      <VideoPlayer post={post} />
    </QueryClientProvider>
  );

  const slider = view.container.querySelector('input[type="range"]');
  const bar = slider?.parentElement;

  expect(bar).toBeTruthy();

  bar?.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, clientX: 100, clientY: 10 }));

  await expect.poll(() => view.container.querySelectorAll("video").length).toBe(1);
});
