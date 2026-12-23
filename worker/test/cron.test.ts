// Intent: PORT-43 collector — the daily cron reads yesterday's rows, writes the
// R2 bronze file and upserts daily counts into D1.
import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.ts";
import { runDaily } from "../src/cron.ts";
import { localEnv, sqlApi } from "./helpers.ts";

const row = (o: Record<string, unknown>) =>
  JSON.stringify({ timestamp: "2026-12-22 10:00:00", event: "pageview", path: "/", locale: "en", referrer_host: "", country: "ES", device: "desktop", sample_interval: 1, ...o });

const DAY = [
  row({}),
  row({ timestamp: "2026-12-22 11:00:00" }),
  row({ timestamp: "2026-12-22 12:00:00", sample_interval: 10 }),
  row({ event: "click:ext/email-footer", device: "mobile", locale: "es", path: "/es/" }),
].join("\n");

const NOW = new Date("2026-12-23T02:15:00Z");

test("writes bronze NDJSON and sums sample intervals into daily_stats; a rerun leaves the same rows", async () => {
  const api = await sqlApi(200, DAY + "\n");
  const { env, dispose } = await localEnv({ SQL_API_BASE: api.base, ACCOUNT_ID: "acc123", ANALYTICS_SQL_TOKEN: "tok" });

  const out = await runDaily(env, NOW);
  assert.deepEqual(out, { day: "2026-12-22", rows: 4 });
  assert.equal(api.asked[0].url, "/client/v4/accounts/acc123/analytics_engine/sql");
  assert.equal(api.asked[0].auth, "Bearer tok");
  assert.match(api.asked[0].sql, /2026-12-22 00:00:00/);

  const bronze = await env.BRONZE.get("bronze/dt=2026-12-22/events.ndjson");
  assert.equal(await bronze!.text(), DAY + "\n");

  const read = async () =>
    (await env.DB.prepare("SELECT event, locale, device, count FROM daily_stats WHERE day='2026-12-22' ORDER BY event, locale").all()).results;
  const first = await read();
  assert.deepEqual(first, [
    { event: "click:ext/email-footer", locale: "es", device: "mobile", count: 1 },
    { event: "pageview", locale: "en", device: "desktop", count: 12 },
  ]);
  await runDaily(env, NOW);
  assert.deepEqual(await read(), first);
  api.close();
  await dispose();
});

test("an empty day writes an empty bronze file and no counts", async () => {
  const api = await sqlApi(200, "");
  const { env, dispose } = await localEnv({ SQL_API_BASE: api.base, ACCOUNT_ID: "a", ANALYTICS_SQL_TOKEN: "t" });
  await runDaily(env, new Date("2026-03-01T02:15:00Z"));
  assert.equal(await (await env.BRONZE.get("bronze/dt=2026-02-28/events.ndjson"))!.text(), "");
  const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM daily_stats WHERE day='2026-02-28'").first<{ n: number }>();
  assert.equal(n!.n, 0);
  api.close();
  await dispose();
});

test("a SQL API error fails the run and writes nothing", async () => {
  const api = await sqlApi(403, '{"errors":[{"message":"forbidden"}]}');
  const { env, dispose } = await localEnv({ SQL_API_BASE: api.base, ACCOUNT_ID: "a", ANALYTICS_SQL_TOKEN: "bad" });
  await assert.rejects(worker.scheduled({} as ScheduledController, env), /SQL API 403/);
  assert.equal(await env.BRONZE.get("bronze/dt=" + new Date(Date.now() - 864e5).toISOString().slice(0, 10) + "/events.ndjson"), null);
  api.close();
  await dispose();
});
