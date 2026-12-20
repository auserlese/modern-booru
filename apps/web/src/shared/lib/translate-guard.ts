/**
 * Browser page translation (Google Translate in Chrome and Edge) replaces text nodes with `<font>` wrappers behind
 * React's back. React then calls `removeChild`/`insertBefore` on a node that is no longer where it left it, the DOM throws
 * `NotFoundError`, and the whole route dies. The components keep dynamic text in elements of their own so this rarely
 * happens; this guard covers whatever text node still slips through. It only acts when the DOM call would have thrown:
 * a node that is already gone is not removed again, and a node placed before a swapped sibling goes to the end instead.
 * Without translation it never changes behaviour.
 *
 * Returns a function that puts the browser's own methods back.
 */
export function installTranslateGuard(): () => void {
  const originalRemove: (this: Node, child: Node) => Node = Reflect.get(
    Node.prototype,
    "removeChild"
  );
  const originalInsert: (this: Node, node: Node, reference: Node | null) => Node = Reflect.get(
    Node.prototype,
    "insertBefore"
  );

  Object.defineProperty(Node.prototype, "removeChild", {
    configurable: true,
    writable: true,
    value(this: Node, child: Node) {
      return child.parentNode === this ? originalRemove.call(this, child) : child;
    },
  });
  Object.defineProperty(Node.prototype, "insertBefore", {
    configurable: true,
    writable: true,
    value(this: Node, node: Node, reference: Node | null) {
      return reference && reference.parentNode !== this
        ? this.appendChild(node)
        : originalInsert.call(this, node, reference);
    },
  });

  return () => {
    Object.defineProperty(Node.prototype, "removeChild", {
      configurable: true,
      writable: true,
      value: originalRemove,
    });
    Object.defineProperty(Node.prototype, "insertBefore", {
      configurable: true,
      writable: true,
      value: originalInsert,
    });
  };
}
