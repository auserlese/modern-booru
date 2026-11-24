import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";

import { m } from "@/shared/i18n";
import { isTypingTarget } from "@/shared/lib/shortcuts/registry";
import { CloseIcon, MinusIcon, PlusIcon } from "@/shared/ui/components/icons";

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
const hudButton =
  "inline-flex size-7 items-center justify-center rounded-full text-[rgba(232,230,224,0.75)] outline-none hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-white/60";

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

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || isTypingTarget(event.target)) {
        return;
      }

      const { fit: box, stage: area } = geometry.current;
      const origin = { x: 0, y: 0 };

      if (event.key === "+" || event.key === "=") {
        setView((current) => zoomAt(current, current.scale * ZOOM_STEP, origin, box, area));
      } else if (event.key === "-") {
        setView((current) => zoomAt(current, current.scale / ZOOM_STEP, origin, box, area));
      } else if (event.key === "0") {
        setView(fitView);
      }
    };

    window.addEventListener("keydown", onKey);

    return () => {
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  const distance = () => {
    const [a, b] = [...pointers.current.values()];

    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };

  const zoomed = view.scale > 1.01;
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
      className="group relative flex size-full touch-none items-center justify-center overflow-hidden"
      style={{ cursor: zoomed ? (dragging ? "grabbing" : "grab") : "zoom-in" }}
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
        data-testid="zoom-hud"
        data-zoomed={zoomed}
        className="absolute bottom-2.5 left-1/2 z-[2] flex -translate-x-1/2 cursor-default items-center gap-0.5 rounded-full border border-white/10 bg-[rgba(14,14,16,0.82)] p-[3px] opacity-0 backdrop-blur-[10px] transition-opacity duration-150 group-focus-within:opacity-100 group-hover:opacity-100 data-[zoomed=true]:opacity-100"
        // Pressing a zoom button must not begin a pan, and a double click on it must not toggle the image.
        onPointerDown={(event) => {
          event.stopPropagation();
        }}
        onDoubleClick={(event) => {
          event.stopPropagation();
        }}
      >
        <button
          type="button"
          aria-label={m.zoom_out()}
          title={m.zoom_out()}
          onClick={() => {
            setView(zoomAt(view, view.scale / ZOOM_STEP, { x: 0, y: 0 }, fit, stage));
          }}
          className={hudButton}
        >
          <MinusIcon />
        </button>
        <span
          data-testid="zoom-percent"
          className="min-w-[46px] text-center font-mono text-[11px] text-[#e8e6e0]"
        >
          {Math.round(view.scale * 100)}%
        </span>
        <button
          type="button"
          aria-label={m.zoom_in()}
          title={m.zoom_in()}
          onClick={() => {
            setView(zoomAt(view, view.scale * ZOOM_STEP, { x: 0, y: 0 }, fit, stage));
          }}
          className={hudButton}
        >
          <PlusIcon />
        </button>
        {zoomed ? (
          <button
            type="button"
            aria-label={m.zoom_fit()}
            title={m.zoom_fit()}
            onClick={() => {
              setView(fitView);
            }}
            className={hudButton}
          >
            <CloseIcon />
          </button>
        ) : null}
      </div>
    </div>
  );
}
