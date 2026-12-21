/**
 * Emulates what Google Translate does to a page: every text node is swapped for
 * <font><font>translated</font></font>, and text nodes React adds later are swapped the same way.
 * This is the DOM edit that makes React's removeChild/insertBefore throw NotFoundError.
 */
export const googleTranslateEmulation = () => {
  const SKIP = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEXTAREA"]);

  const wrap = (text) => {
    const parent = text.parentNode;
    if (
      !parent ||
      SKIP.has(parent.nodeName) ||
      parent.nodeName === "FONT" ||
      !text.nodeValue?.trim()
    )
      return;
    const outer = document.createElement("font");
    const inner = document.createElement("font");
    outer.style.verticalAlign = "inherit";
    inner.style.verticalAlign = "inherit";
    inner.textContent = text.nodeValue;
    outer.append(inner);
    parent.replaceChild(outer, text);
  };

  const sweep = (root) => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(wrap);
  };

  document.documentElement.classList.add("translated-ltr");
  sweep(document.body);
  new MutationObserver((records) => {
    for (const record of records) {
      record.addedNodes.forEach((node) => {
        if (node.nodeType === Node.TEXT_NODE) wrap(node);
        else if (node.nodeType === Node.ELEMENT_NODE) sweep(node);
      });
    }
  }).observe(document.body, { childList: true, subtree: true });
};
