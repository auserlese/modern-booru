import { describe, expect, it } from "vitest";

import { PEEK_GAP, PEEK_MARGIN, peekSize, placePeek } from "./place";

const viewport = { width: 1400, height: 900 };

describe("peekSize", () => {
  it("is 380 wide for an ordinary image", () => {
    expect(peekSize({ width: 1000, height: 1000 }, viewport).width).toBe(380);
  });

  it("narrows a tall image so the card fits the viewport", () => {
    const size = peekSize({ width: 100, height: 1000 }, viewport);

    expect(size.width).toBeLessThan(380);
    expect(size.height).toBeLessThanOrEqual(viewport.height * 0.8 + 0.001);
  });
});

describe("placePeek", () => {
  const card = { width: 380, height: 420 };

  it("sits to the right of the tile, centred on it", () => {
    const place = placePeek({ left: 100, top: 300, width: 200, height: 200 }, viewport, card);

    expect(place.left).toBe(100 + 200 + PEEK_GAP);
    expect(place.top).toBe(400 - 210);
  });

  it("flips to the left when the right has no room", () => {
    const place = placePeek({ left: 1100, top: 300, width: 200, height: 200 }, viewport, card);

    expect(place.left).toBe(1100 - PEEK_GAP - 380);
  });

  it("stays inside the viewport vertically", () => {
    expect(placePeek({ left: 100, top: 0, width: 200, height: 100 }, viewport, card).top).toBe(
      PEEK_MARGIN
    );
    expect(placePeek({ left: 100, top: 880, width: 200, height: 100 }, viewport, card).top).toBe(
      900 - 420 - PEEK_MARGIN
    );
  });

  it("is pinned to the edge on a viewport too narrow for either side", () => {
    const place = placePeek(
      { left: 100, top: 100, width: 300, height: 200 },
      { width: 600, height: 900 },
      card
    );

    expect(place.left).toBeGreaterThanOrEqual(PEEK_MARGIN);
    expect(place.left + card.width).toBeLessThanOrEqual(600 - PEEK_MARGIN);
  });
});
