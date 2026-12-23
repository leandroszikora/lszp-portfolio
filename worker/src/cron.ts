import type { Env } from "./collect.ts";
import { SCHEMA } from "./stats.ts";

export function yesterday(now: Date): string {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1));
  return d.toISOString().slice(0, 10);
}

interface SqlRow {
  timestamp: string;
  event: string;
  path: string;
  locale: string;
  referrer_host: string;
  country: string;
  device: string;
  sample_interval: number;
}

export function query(dataset: string, day: string): string {
  // Dataset and day come from config and the clock, never from a request.
  return `SELECT timestamp, blob1 AS event, blob2 AS path, blob3 AS locale, blob4 AS referrer_host,
  blob5 AS country, blob6 AS device, _sample_interval AS sample_interval
FROM ${dataset}
WHERE timestamp >= toDateTime('${day} 00:00:00') AND timestamp < toDateTime('${day} 00:00:00') + INTERVAL '1' DAY
ORDER BY timestamp FORMAT JSONEachRow`;
}

export function aggregate(rows: SqlRow[]) {
  const m = new Map<string, { row: SqlRow; count: number }>();
  for (const r of rows) {
    const k = JSON.stringify([r.event, r.path, r.locale, r.referrer_host, r.country, r.device]);
    const cur = m.get(k);
    // Analytics Engine samples under load; each stored row stands for _sample_interval events.
    const n = Number(r.sample_interval) || 1;
    if (cur) cur.count += n;
    else m.set(k, { row: r, count: n });
  }
  return [...m.values()];
}

export async function runDaily(env: Env, now = new Date()): Promise<{ day: string; rows: number }> {
  const day = yesterday(now);
  const res = await fetch(`${env.SQL_API_BASE}/client/v4/accounts/${env.ACCOUNT_ID}/analytics_engine/sql`, {
    method: "POST",
    headers: { Authorization: `Bearer ${env.ANALYTICS_SQL_TOKEN}` },
    body: query(env.DATASET, day),
  });
  if (!res.ok) throw new Error(`SQL API ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const ndjson = (await res.text()).trim();
  const rows: SqlRow[] = ndjson ? ndjson.split("\n").map((l) => JSON.parse(l)) : [];

  await env.BRONZE.put(`bronze/dt=${day}/events.ndjson`, ndjson ? ndjson + "\n" : "", {
    httpMetadata: { contentType: "application/x-ndjson" },
  });

  await env.DB.exec(SCHEMA.replace(/\n\s*/g, " "));
  const insert = env.DB.prepare(
    `INSERT INTO daily_stats (day, event, path, locale, referrer_host, country, device, count)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );
  // One batch is one transaction: a rerun replaces the day wholesale.
  await env.DB.batch([
    env.DB.prepare("DELETE FROM daily_stats WHERE day = ?").bind(day),
    ...aggregate(rows).map(({ row: r, count }) =>
      insert.bind(day, r.event, r.path, r.locale, r.referrer_host, r.country, r.device, count)
    ),
  ]);
  return { day, rows: rows.length };
}
