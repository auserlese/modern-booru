import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";

import { m } from "@/shared/i18n";

import {
  clampView,
  fitSize,
  fitView,
  swipeOf,
  toggleActual,
  wheelFactor,
  zoomAt,
  type Point,
  type Size,
  type View,
} from "../model/zoom";

type Props = {
  /** The image's own pixel size: its aspect ratio decides the box and 100% is one image pixel per screen pixel. */
  natural: Size;
  /** Renders the image into the box it is given; `scale` lets it ask for a larger Rendition while zoomed. */
  children: (box: Size, scale: number) => React.ReactNode;
  /** Drawn inside the box, over the image, scaling with it (notes). */
  overlay?: React.ReactNode;
  /** A swipe at fit: 1 for next, -1 for previous. */
  onSwipe?: (direction: 1 | -1) => void;
};

const ZOOM_STEP = 1.25;

/**
 * An image zooms with the wheel (anchored at the cursor) or two fingers, pans by dragging while zoomed, toggles
 * between fit and 100% on a double click, and a horizontal swipe at fit moves to the neighbouring Post. Mount it
 * with a `key` per Post so a new Post starts at fit. The keyboard can zoom too: + and -, 0 for fit.
 */
export function ZoomStage({ natural, children, overlay, onSwipe }: Props) {
  const stageRef = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState<Size>({ width: 0, height: 0 });
  const [view, setView] = useState<View>(fitView);
  const [dragging, setDragging] = useState(false);
  const pointers = useRef(new Map<number, Point>());
  const gesture = useRef<{ start: Point; view: View; pinch: number | null } | null>(null);
  const fit = fitSize(stage, natural);
  // The wheel listener is attached once and reads the latest geometry from here.
  const geometry = useRef({ fit, stage });

  useEffect(() => {
    geometry.current = { fit, stage };
  });

  useLayoutEffect(() => {
    const element = stageRef.current;

    if (!element) {
      return undefined;
    }

    const measure = () => {
      setStage({ width: element.clientWidth, height: element.clientHeight });
    };

    measure();
    const observer = new ResizeObserver(measure);

    observer.observe(element);

    return () => {
      observer.disconnect();
    };
  }, []);

  const focusOf = (clientX: number, clientY: number): Point => {
    const rect = stageRef.current?.getBoundingClientRect();

    return rect
      ? { x: clientX - rect.left - rect.width / 2, y: clientY - rect.top - rect.height / 2 }
      : { x: 0, y: 0 };
  };

  // React attaches wheel listeners as passive, so a page scroll could not be cancelled from onWheel.
  useEffect(() => {
    const element = stageRef.current;

    if (!element) {
      return undefined;
    }

    const onWheel = (event: WheelEvent) => {
      event.preventDefault();

      const rect = element.getBoundingClientRect();
      const focus = {
        x: event.clientX - rect.left - rect.width / 2,
        y: event.clientY - rect.top - rect.height / 2,
      };

      setView((current) =>
        zoomAt(
          current,
          current.scale * wheelFactor(event.deltaY),
          focus,
          geometry.current.fit,
          geometry.current.stage
        )
      );
    };

    element.addEventListener("wheel", onWheel, { passive: false });

    return () => {
      element.removeEventListener("wheel", onWheel);
    };
  }, []);

  const distance = () => {
    const [a, b] = [...pointers.current.values()];

    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };

  const box = fit;
  const contentStyle: CSSProperties & { "--zoom": number } = {
    width: box.width,
    height: box.height,
    transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`,
    transformOrigin: "center",
    "--zoom": view.scale,
  };

  return (
    <div
      ref={stageRef}
      data-testid="zoom-stage"
      data-scale={view.scale.toFixed(2)}
      className="relative flex size-full touch-none items-center justify-center overflow-hidden"
      style={{ cursor: view.scale > 1 ? (dragging ? "grabbing" : "grab") : undefined }}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
        gesture.current = {
          start: { x: event.clientX, y: event.clientY },
          view,
          pinch: pointers.current.size === 2 ? distance() : null,
        };
        setDragging(true);
      }}
      onPointerMove={(event) => {
        const state = gesture.current;

        if (!state || !pointers.current.has(event.pointerId)) {
          return;
        }

        pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });

        if (pointers.current.size === 2 && state.pinch) {
          const [a, b] = [...pointers.current.values()];
          const middle = a && b ? focusOf((a.x + b.x) / 2, (a.y + b.y) / 2) : { x: 0, y: 0 };

          setView(
            zoomAt(state.view, state.view.scale * (distance() / state.pinch), middle, fit, stage)
          );

          return;
        }

        setView(
          clampView(
            {
              scale: state.view.scale,
              x: state.view.x + event.clientX - state.start.x,
              y: state.view.y + event.clientY - state.start.y,
            },
            fit,
            stage
          )
        );
      }}
      onPointerUp={(event) => {
        const state = gesture.current;

        pointers.current.delete(event.pointerId);

        if (state && pointers.current.size === 0) {
          const direction = swipeOf(
            event.clientX - state.start.x,
            event.clientY - state.start.y,
            state.view.scale
          );

          if (direction !== 0 && event.pointerType === "touch") {
            onSwipe?.(direction);
          }

          gesture.current = null;
          setDragging(false);
        }
      }}
      onPointerCancel={(event) => {
        pointers.current.delete(event.pointerId);
        gesture.current = null;
        setDragging(false);
      }}
      onDoubleClick={(event) => {
        setView((current) =>
          toggleActual(current, focusOf(event.clientX, event.clientY), fit, stage, natural)
        );
      }}
    >
      {box.width > 0 ? (
        <div
          data-testid="zoom-content"
          className="relative"
          style={contentStyle}
        >
          {children(box, view.scale)}
          {overlay}
        </div>
      ) : null}

      <div
        role="group"
        aria-label={m.zoom_controls()}
        className="absolute right-3 bottom-3 flex overflow-hidden rounded-lg border bg-background/80 backdrop-blur"
        // Pressing a zoom button must not begin a pan, and a double click on it must not toggle the image.
        onPointerDown={(event) => {
          event.stopPropagation();
        }}
        onDoubleClick={(event) => {
          event.stopPropagation();
        }}
      >
        {(
          [
            [
              m.zoom_out(),
              "−",
              () => zoomAt(view, view.scale / ZOOM_STEP, { x: 0, y: 0 }, fit, stage),
            ],
            [m.zoom_fit(), m.zoom_fit_short(), () => fitView],
            [
              m.zoom_in(),
              "+",
              () => zoomAt(view, view.scale * ZOOM_STEP, { x: 0, y: 0 }, fit, stage),
            ],
          ] as const
        ).map(([label, text, next]) => (
          <button
            key={label}
            type="button"
            aria-label={label}
            title={label}
            onClick={() => {
              setView(next());
            }}
            className="h-8 min-w-8 px-2 font-mono text-xs outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}
