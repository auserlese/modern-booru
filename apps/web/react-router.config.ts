import type { Config } from "@react-router/dev/config";

export default {
  ssr: true,
  appDirectory: "src/app",
  // The whole route manifest ships with the first page. The default asks the server for `/__manifest?paths=…` after
  // load, a JSON address per combination of links on screen, and a crawler that renders the page fetches each one.
  routeDiscovery: { mode: "initial" },
} satisfies Config;
