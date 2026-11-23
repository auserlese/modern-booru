// Launches Chromium for an e2e script and fails the script when any page throws an uncaught error or logs a
// console error, unless the message is allow-listed with a reason. The check runs when the script closes the browser.
//
//   const browser = await launchGuarded({ allow: [{ match: /Failed to load resource.*404/, reason: "the script opens a missing post on purpose" }] });
import { chromium } from "playwright";

export async function launchGuarded({ allow = [] } = {}) {
  for (const entry of allow) {
    if (!(entry.match instanceof RegExp) || !entry.reason) {
      throw new Error("an allow-list entry needs a `match` RegExp and a `reason`");
    }
  }

  const browser = await chromium.launch();
  const problems = [];
  const allowed = (text) => allow.some((entry) => entry.match.test(text));
  const report = (kind, text, where) => {
    const line = `${kind}: ${text}${where ? ` (${where})` : ""}`;

    if (!allowed(line)) {
      problems.push(line);
    }
  };
  const watch = (page) => {
    page.on("pageerror", (error) => report("pageerror", `${error.name}: ${error.message}`, page.url()));
    page.on("console", (message) => {
      if (message.type() === "error") {
        const { url, lineNumber } = message.location();

        report("console.error", message.text(), `${page.url()} from ${url}:${lineNumber}`);
      }
    });
  };
  const watchContext = (context) => {
    context.on("page", watch);

    return context;
  };
  const newContext = browser.newContext.bind(browser);
  const newPage = browser.newPage.bind(browser);
  const close = browser.close.bind(browser);

  browser.newContext = async (...args) => watchContext(await newContext(...args));
  browser.newPage = async (...args) => {
    const page = await newPage(...args);

    watch(page);

    return page;
  };
  browser.problems = () => [...problems];
  browser.close = async () => {
    await close();

    if (problems.length) {
      throw new Error(`the browser reported ${problems.length} error(s):\n${problems.join("\n")}`);
    }
  };

  return browser;
}
