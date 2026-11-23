import { createServer, type IncomingMessage, type Server } from "node:http";

export type SauceRequest = { query: Record<string, string>; userAgent: string | null };

export type FakeSauceNao = {
  url: string;
  requests: SauceRequest[];
  /** The next answers, in order, as `[status, body]`. After them the normal answer is served again. */
  queue: [number, unknown][];
  close(): Promise<void>;
};

/** SauceNAO's `output_type=2` answer, shaped like its search API page documents. */
export const SAUCE_ANSWER = {
  header: { user_id: "1", account_type: "1", status: 0, results_requested: 10, results_returned: 4 },
  results: [
    {
      header: { similarity: "93.41", thumbnail: "https://img1.saucenao.com/x.jpg", index_id: 5, index_name: "Index #5: Pixiv Images - 1_p0.jpg", dupes: 0 },
      data: { ext_urls: ["https://www.pixiv.net/artworks/152100655"], title: "Cat" },
    },
    {
      header: { similarity: "71.0", thumbnail: "https://img1.saucenao.com/y.jpg", index_id: 9, index_name: "Index #9: Danbooru - 2.jpg", dupes: 0, width: 800, height: 600 },
      data: { ext_urls: ["javascript:alert(1)", "https://danbooru.donmai.us/posts/2"] },
    },
    {
      header: { similarity: "55", index_name: "Index #99: Some Booru - 3.jpg", index_id: 99 },
      data: { ext_urls: ["https://obscure.example/p/3"] },
    },
    { header: { similarity: "40", index_id: 1 }, data: {} },
  ],
};

export async function startFakeSauceNao(): Promise<FakeSauceNao> {
  const requests: SauceRequest[] = [];
  const queue: [number, unknown][] = [];
  const server: Server = createServer((req: IncomingMessage, res) => {
    const url = new URL(req.url ?? "/", "http://fake");

    requests.push({ query: Object.fromEntries(url.searchParams), userAgent: req.headers["user-agent"] ?? null });

    const [status, body] = queue.shift() ?? [200, SAUCE_ANSWER];

    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(body));
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));

  const address = server.address();

  if (typeof address !== "object" || address === null) {
    throw new Error("fake SauceNAO is not listening");
  }

  return {
    url: `http://127.0.0.1:${address.port}`,
    requests,
    queue,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}
