export type Size = { width: number; height: number };
export type Point = { x: number; y: number };
/** `x` and `y` are the pan in stage pixels, from the centred position. */
export type View = { scale: number; x: number; y: number };

export const MIN_SCALE = 1;
export const MAX_SCALE = 8;
/** The scale a Post with no more pixels than the stage still zooms to on a double click. */
export const FALLBACK_ZOOM = 2;

export const fitView: View = { scale: MIN_SCALE, x: 0, y: 0 };

/** The box an image fills at fit: contained in the stage, never enlarged past its own pixels. */
export function fitSize(stage: Size, natural: Size): Size {
  if (natural.width <= 0 || natural.height <= 0 || stage.width <= 0 || stage.height <= 0) {
    return { width: 0, height: 0 };
  }

  const ratio = Math.min(stage.width / natural.width, stage.height / natural.height, 1);

  return { width: natural.width * ratio, height: natural.height * ratio };
}

// `+ 0` turns a -0 from the clamp into 0.
const limit = (value: number, bound: number) => Math.min(Math.max(value, -bound), bound) + 0;

/** Keeps the scale in range and the image from being dragged away: it may only move while it overflows the stage. */
export function clampView(view: View, fit: Size, stage: Size): View {
  const scale = Math.min(Math.max(view.scale, MIN_SCALE), MAX_SCALE);
  const maxX = Math.max(0, (fit.width * scale - stage.width) / 2);
  const maxY = Math.max(0, (fit.height * scale - stage.height) / 2);

  return { scale, x: limit(view.x, maxX), y: limit(view.y, maxY) };
}

/**
 * Zooms to `scale` keeping the point under `focus` (stage pixels from the stage centre) where it is,
 * which is what makes the wheel feel anchored to the cursor.
 */
export function zoomAt(view: View, scale: number, focus: Point, fit: Size, stage: Size): View {
  const next = Math.min(Math.max(scale, MIN_SCALE), MAX_SCALE);
  const ratio = next / view.scale;

  return clampView(
    {
      scale: next,
      x: focus.x - (focus.x - view.x) * ratio,
      y: focus.y - (focus.y - view.y) * ratio,
    },
    fit,
    stage
  );
}

/** The scale at which one image pixel is one screen pixel. */
export function actualScale(fit: Size, natural: Size): number {
  return fit.width > 0 ? natural.width / fit.width : 1;
}

/** Double click: back to fit when zoomed, else to 100%, or a fixed zoom when fit already is 100%. */
export function toggleActual(
  view: View,
  focus: Point,
  fit: Size,
  stage: Size,
  natural: Size
): View {
  if (view.scale > MIN_SCALE + 0.01) {
    return fitView;
  }

  const actual = actualScale(fit, natural);

  return zoomAt(view, actual > MIN_SCALE + 0.05 ? actual : FALLBACK_ZOOM, focus, fit, stage);
}

/** A wheel notch as a scale factor; a trackpad's small deltas zoom smoothly. */
export function wheelFactor(deltaY: number): number {
  return Math.exp(-deltaY * 0.0015);
}

export type Swipe = -1 | 0 | 1;

/** A quick horizontal drag at fit moves to the next (-1 dx) or previous (+1 dx) Post. */
export function swipeOf(dx: number, dy: number, scale: number): Swipe {
  if (scale > MIN_SCALE + 0.01 || Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) {
    return 0;
  }

  return dx < 0 ? 1 : -1;
}
