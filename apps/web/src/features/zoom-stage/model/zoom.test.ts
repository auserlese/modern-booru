import { describe, expect, it } from "vitest";

import {
  actualScale,
  clampView,
  fitSize,
  fitView,
  MAX_SCALE,
  swipeOf,
  toggleActual,
  zoomAt,
} from "./zoom";

const stage = { width: 800, height: 600 };

describe("fitSize", () => {
  it("contains the image and never enlarges it", () => {
    expect(fitSize(stage, { width: 1600, height: 600 })).toEqual({ width: 800, height: 300 });
    expect(fitSize(stage, { width: 100, height: 50 })).toEqual({ width: 100, height: 50 });
    expect(fitSize(stage, { width: 0, height: 50 })).toEqual({ width: 0, height: 0 });
  });
});

describe("clampView", () => {
  const fit = { width: 800, height: 300 };

  it("keeps the scale in range", () => {
    expect(clampView({ scale: 20, x: 0, y: 0 }, fit, stage).scale).toBe(MAX_SCALE);
    expect(clampView({ scale: 0.2, x: 0, y: 0 }, fit, stage).scale).toBe(1);
  });

  it("does not let an image smaller than the stage move", () => {
    expect(clampView({ scale: 1, x: 99, y: -99 }, fit, stage)).toEqual({ scale: 1, x: 0, y: 0 });
  });

  it("lets a zoomed image move only as far as its edge reaches the stage edge", () => {
    expect(clampView({ scale: 2, x: 9999, y: 9999 }, fit, stage)).toEqual({
      scale: 2,
      x: 400,
      y: 0,
    });
    expect(clampView({ scale: 4, x: 0, y: -9999 }, fit, stage).y).toBe(-300);
  });
});

describe("zoomAt", () => {
  const fit = { width: 800, height: 600 };

  it("keeps the point under the cursor in place", () => {
    const next = zoomAt(fitView, 2, { x: 200, y: 100 }, fit, stage);

    expect(next.scale).toBe(2);
    // the content point under the cursor (200 from centre at fit) lands at 200 * 2 + pan: back under the cursor
    expect(200 * 2 + next.x).toBeCloseTo(200);
    expect(next.x).toBeCloseTo(-200);
    expect(next.y).toBeCloseTo(-100);
  });

  it("zooming at the centre does not pan", () => {
    expect(zoomAt(fitView, 3, { x: 0, y: 0 }, fit, stage)).toEqual({ scale: 3, x: 0, y: 0 });
  });

  it("clamps the pan a corner zoom asks for", () => {
    const next = zoomAt(fitView, 2, { x: 400, y: 300 }, fit, stage);

    expect(next).toEqual({ scale: 2, x: -400, y: -300 });
  });
});

describe("toggleActual", () => {
  const natural = { width: 1600, height: 1200 };
  const fit = { width: 800, height: 600 };

  it("zooms to 100% from fit and back to fit when zoomed", () => {
    expect(actualScale(fit, natural)).toBe(2);

    const zoomed = toggleActual(fitView, { x: 0, y: 0 }, fit, stage, natural);

    expect(zoomed.scale).toBe(2);
    expect(toggleActual(zoomed, { x: 0, y: 0 }, fit, stage, natural)).toEqual(fitView);
  });

  it("uses a fixed zoom when the image is already at its own size", () => {
    const small = { width: 400, height: 300 };

    expect(toggleActual(fitView, { x: 0, y: 0 }, small, stage, small).scale).toBe(2);
  });
});

describe("swipeOf", () => {
  it("is a swipe only when long, mostly horizontal and not zoomed", () => {
    expect(swipeOf(-80, 10, 1)).toBe(1);
    expect(swipeOf(80, 10, 1)).toBe(-1);
    expect(swipeOf(30, 0, 1)).toBe(0);
    expect(swipeOf(80, 70, 1)).toBe(0);
    expect(swipeOf(-80, 0, 2)).toBe(0);
  });
});
