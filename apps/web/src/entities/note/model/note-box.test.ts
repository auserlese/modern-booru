import { describe, expect, it } from "vitest";

import { boxStyle, popupPlacement } from "./note-box";

describe("boxStyle", () => {
  it("turns the percent box into CSS", () => {
    expect(boxStyle({ x: 10, y: 20, width: 25, height: 12.5 })).toEqual({
      left: "10%",
      top: "20%",
      width: "25%",
      height: "12.5%",
    });
  });
});

describe("popupPlacement", () => {
  it("opens below and to the right for a box in the upper left", () => {
    expect(popupPlacement({ x: 5, y: 10, width: 20, height: 10 })).toEqual({
      horizontal: "start",
      vertical: "below",
    });
  });

  it("opens above and to the left for a box in the lower right", () => {
    expect(popupPlacement({ x: 70, y: 80, width: 20, height: 10 })).toEqual({
      horizontal: "end",
      vertical: "above",
    });
  });

  it("decides vertically by the box's bottom edge", () => {
    expect(popupPlacement({ x: 0, y: 50, width: 10, height: 10 }).vertical).toBe("below");
    expect(popupPlacement({ x: 0, y: 60, width: 10, height: 10 }).vertical).toBe("above");
  });
});
