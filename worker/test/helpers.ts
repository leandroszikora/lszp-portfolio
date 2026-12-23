import { join } from "node:path";
import { afterEach } from "node:test";
import { createServer, type Server } from "node:http";
import { getPlatformProxy } from "wrangler";
import type { Env } from "../src/collect.ts";

export interface Recorded {
  indexes?: string[];
  blobs?: (string | null)[];
  doubles?: number[];
}

const open = new Set<() => Promise<void>>();
// A failing assertion skips the test's own dispose, and the live workerd process would hang the run.
afterEach(async () => {
  await Promise.all([...open].map((d) => d()));
  open.clear();
});

/** Real local D1 and R2 from wrangler.toml; only Analytics Engine is recorded, since it is write-only. */
export async function localEnv(overrides: Partial<Env> = {}) {
  const proxy = await getPlatformProxy<Env>({ configPath: join(import.meta.dirname, "..", "wrangler.toml"), persist: false });
  const points: Recorded[] = [];
  const env = {
    ...proxy.env,
    EVENTS: { writeDataPoint: (p: Recorded) => void points.push(p) } as unknown as AnalyticsEngineDataset,
    ...overrides,
  } as Env;
  const dispose = () => proxy.dispose();
  open.add(dispose);
  return { env, points, dispose };
}

/** Stand-in for the Analytics Engine SQL API: records what it was asked and answers with fixed NDJSON. */
export async function sqlApi(status: number, body: string) {
  const asked: { url: string; auth: string | undefined; sql: string }[] = [];
  const server: Server = createServer((req, res) => {
    let sql = "";
    req.on("data", (c) => (sql += c));
    req.on("end", () => {
      asked.push({ url: req.url ?? "", auth: req.headers.authorization, sql });
      res.writeHead(status).end(body);
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const port = (server.address() as { port: number }).port;
  return { base: `http://127.0.0.1:${port}`, asked, close: () => server.close() };
}

export const beaconRequest = (body: unknown, headers: Record<string, string> = {}, method = "POST") =>
  new Request("https://t.leandroszikora.dev/e", {
    method,
    body: method === "POST" ? (typeof body === "string" ? body : JSON.stringify(body)) : undefined,
    headers: {
      "Content-Type": "text/plain;charset=UTF-8",
      Origin: "https://leandroszikora.dev",
      "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
      ...headers,
    },
  });
