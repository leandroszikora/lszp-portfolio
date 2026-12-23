import type { Env } from "./collect.ts";

export const SCHEMA = `CREATE TABLE IF NOT EXISTS daily_stats (
  day TEXT NOT NULL,
  event TEXT NOT NULL,
  path TEXT NOT NULL,
  locale TEXT NOT NULL,
  referrer_host TEXT NOT NULL,
  country TEXT NOT NULL,
  device TEXT NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY (day, event, path, locale, referrer_host, country, device)
)`;

const DAYS = 90;

interface Row {
  day: string;
  event: string;
  path: string;
  locale: string;
  referrer_host: string;
  count: number;
}

export function shapeStats(rows: Row[]) {
  const byDay = new Map<
    string,
    {
      date: string;
      pageviews: number;
      events: Record<string, number>;
      locales: Record<string, number>;
      pages: Record<string, number>;
      referrers: Record<string, number>;
    }
  >();
  for (const r of rows) {
    let d = byDay.get(r.day);
    if (!d) byDay.set(r.day, (d = { date: r.day, pageviews: 0, events: {}, locales: {}, pages: {}, referrers: {} }));
    d.events[r.event] = (d.events[r.event] ?? 0) + r.count;
    if (r.event === "pageview") {
      d.pageviews += r.count;
      d.locales[r.locale] = (d.locales[r.locale] ?? 0) + r.count;
      d.pages[r.path] = (d.pages[r.path] ?? 0) + r.count;
      if (r.referrer_host) d.referrers[r.referrer_host] = (d.referrers[r.referrer_host] ?? 0) + r.count;
    }
  }
  return [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export async function handleStats(request: Request, env: Env): Promise<Response> {
  const headers = {
    "Access-Control-Allow-Origin": "*",
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "public, max-age=3600",
  };
  if (request.method !== "GET") return new Response(null, { status: 405, headers: { Allow: "GET" } });

  const cache = (globalThis as any).caches?.default as Cache | undefined;
  const key = new Request(new URL(request.url).origin + "/v1/stats");
  const hit = await cache?.match(key);
  if (hit) return hit;

  await env.DB.exec(SCHEMA.replace(/\n\s*/g, " "));
  const { results } = await env.DB.prepare(
    `SELECT day, event, path, locale, referrer_host, SUM(count) AS count FROM daily_stats
     WHERE day IN (SELECT DISTINCT day FROM daily_stats ORDER BY day DESC LIMIT ?)
     GROUP BY day, event, path, locale, referrer_host`
  )
    .bind(DAYS)
    .all<Row>();
  const res = new Response(JSON.stringify({ days: shapeStats(results) }), { headers });
  await cache?.put(key, res.clone());
  return res;
}
