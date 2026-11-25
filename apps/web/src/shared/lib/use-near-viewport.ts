import { useEffect, useState } from "react";

/**
 * Whether the element has come within `margin` of the viewport. It stays true once it has, so what it gates is
 * asked for once and never withdrawn by scrolling back up.
 */
export function useNearViewport<T extends Element>(margin = "300px") {
  const [node, setNode] = useState<T | null>(null);
  const [near, setNear] = useState(false);

  useEffect(() => {
    if (!node || near) {
      return undefined;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setNear(true);
        }
      },
      { rootMargin: margin }
    );

    observer.observe(node);

    return () => {
      observer.disconnect();
    };
  }, [node, near, margin]);

  return { ref: setNode, near };
}
