/** The container healthcheck of the server that renders the pages: no API call, so it answers while the API is down. */
export function loader() {
  return new Response("ok\n", {
    headers: { "Content-Type": "text/plain", "Cache-Control": "no-store" },
  });
}
