import { useEffect, useState } from "react";

/** The nearest ancestor that scrolls on its own, or null when the page itself does. */
function scrollerOf(node: Element): Element | null {
  for (let parent = node.parentElement; parent; parent = parent.parentElement) {
    const { overflowY } = getComputedStyle(parent);

    if (overflowY === "auto" || overflowY === "scroll") {
      return parent;
    }
  }

  return null;
}

/**
 * Whether the element has come within `margin` of what the reader can see. It stays true once it has, so what it
 * gates is asked for once and never withdrawn by scrolling back up.
 *
 * Inside a scrolling panel (the detail sidebar) the margin is measured from the panel's own edge, since the page's
 * viewport never clips what the panel hides; and a panel that is itself off screen (the closed bottom sheet on a
 * phone) shows the reader nothing, so nothing in it is near.
 */
export function useNearViewport<T extends Element>(margin = "300px") {
  const [node, setNode] = useState<T | null>(null);
  const [near, setNear] = useState(false);

  useEffect(() => {
    if (!node || near) {
      return undefined;
    }

    const scroller = scrollerOf(node);
    let closeToPanel = false;
    let panelShown = scroller === null;

    const decide = () => {
      if (closeToPanel && panelShown) {
        setNear(true);
      }
    };

    const watch = new IntersectionObserver(
      ([entry]) => {
        closeToPanel = entry?.isIntersecting === true;
        decide();
      },
      { root: scroller, rootMargin: margin }
    );
    // A sliver of the panel on screen counts as shown; a panel merely touching the screen's edge does not.
    const shown = scroller
      ? new IntersectionObserver(
          ([entry]) => {
            panelShown =
              entry !== undefined && entry.isIntersecting && entry.intersectionRatio > 0.05;
            decide();
          },
          { threshold: [0, 0.05, 0.25, 1] }
        )
      : null;

    watch.observe(node);

    if (scroller) {
      shown?.observe(scroller);
    }

    return () => {
      watch.disconnect();
      shown?.disconnect();
    };
  }, [node, near, margin]);

  return { ref: setNode, near };
}
