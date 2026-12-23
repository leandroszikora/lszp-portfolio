// Intent: PORT-43 collector — GET /v1/stats returns 90 days of daily counts, cached one hour.
import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.ts";
import { localEnv } from "./helpers.ts";
import { SCHEMA } from "../src/stats.ts";

test("returns only the latest 90 days, ordered, with one-hour cache headers", async () => {
  const { env, dispose } = await localEnv();
  await env.DB.exec(SCHEMA.replace(/\n\s*/g, " "));
  const stmts = [];
  for (let i = 0; i < 100; i++) {
    const day = new Date(Date.UTC(2026, 8, 1 + i)).toISOString().slice(0, 10);
    stmts.push(env.DB.prepare("INSERT INTO daily_stats VALUES (?,?,?,?,?,?,?,?)").bind(day, "pageview", "/", "en", "", "ES", "desktop", 3));
    stmts.push(env.DB.prepare("INSERT INTO daily_stats VALUES (?,?,?,?,?,?,?,?)").bind(day, "pageview", "/es/", "es", "", "ES", "mobile", 2));
  }
  await env.DB.batch(stmts);

  const res = await worker.fetch(new Request("https://t.leandroszikora.dev/v1/stats"), env);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("Cache-Control"), "public, max-age=3600");
  assert.equal(res.headers.get("Access-Control-Allow-Origin"), "*");
  const { days } = (await res.json()) as { days: any[] };
  assert.equal(days.length, 90);
  assert.equal(days[0].date, "2026-09-11");
  assert.equal(days[89].date, "2026-12-09");
  assert.deepEqual(days[0], { date: "2026-09-11", pageviews: 5, events: { pageview: 5 }, locales: { en: 3, es: 2 } });
  await dispose();
});

test("an empty table gives an empty list; POST is refused", async () => {
  const { env, dispose } = await localEnv();
  const res = await worker.fetch(new Request("https://t.leandroszikora.dev/v1/stats"), env);
  assert.deepEqual(await res.json(), { days: [] });
  const post = await worker.fetch(new Request("https://t.leandroszikora.dev/v1/stats", { method: "POST" }), env);
  assert.equal(post.status, 405);
  await dispose();
});
