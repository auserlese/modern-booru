import { useState } from "react";

/**
 * Select mode for a list of ids: which are picked, and shift-click to pick the run between the last pick and this one.
 * `order` is the ids as shown, so a range follows what the eye sees.
 */
export function useSelection(order: readonly string[]) {
  const [active, setActive] = useState(false);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [anchor, setAnchor] = useState<string | null>(null);

  const toggle = (id: string, range: boolean) => {
    const next = new Set(picked);
    const from = anchor === null ? -1 : order.indexOf(anchor);
    const to = order.indexOf(id);

    if (range && from !== -1 && to !== -1) {
      // The range takes the state the clicked tile is about to have.
      const on = !picked.has(id);

      for (const between of order.slice(Math.min(from, to), Math.max(from, to) + 1)) {
        if (on) {
          next.add(between);
        } else {
          next.delete(between);
        }
      }
    } else if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }

    setPicked(next);
    setAnchor(id);
  };

  return {
    active,
    picked,
    /** The picked ids in the order shown, and only those still on screen. */
    ids: order.filter((id) => picked.has(id)),
    start: () => {
      setActive(true);
    },
    stop: () => {
      setActive(false);
      setPicked(new Set());
      setAnchor(null);
    },
    toggle,
    selectAll: () => {
      setPicked(new Set(order));
    },
    clear: () => {
      setPicked(new Set());
      setAnchor(null);
    },
  };
}
