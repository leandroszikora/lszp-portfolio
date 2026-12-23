// Intent: PORT-43 collector — POST /e writes one data point (event, path, locale,
// referrer host, country, device class) and never an IP or user agent.
import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.ts";
import { beaconRequest, localEnv } from "./helpers.ts";

const withCountry = (req: Request, country: string) =>
  Object.defineProperty(req, "cf", { value: { country } });

test("a pageview beacon writes one data point with exactly the six fields", async () => {
  const { env, points, dispose } = await localEnv();
  const req = withCountry(
    beaconRequest(
      { e: "pageview", p: "/es/cases/unity-catalog-data-mesh/", l: "es", r: "https://www.google.com/search?q=leandro+szikora" },
      { "CF-Connecting-IP": "203.0.113.9" }
    ),
    "ES"
  );
  const res = await worker.fetch(req, env);
  assert.equal(res.status, 204);
  assert.equal(res.headers.get("Access-Control-Allow-Origin"), "https://leandroszikora.dev");
  assert.deepEqual(points, [
    {
      indexes: ["pageview"],
      blobs: ["pageview", "/es/cases/unity-catalog-data-mesh/", "es", "www.google.com", "ES", "mobile"],
      doubles: [1],
    },
  ]);
  const stored = JSON.stringify(points);
  assert.ok(!stored.includes("203.0.113.9"), "IP must not be stored");
  assert.ok(!stored.includes("Mozilla"), "user agent must not be stored");
  assert.ok(!stored.includes("q=leandro"), "referrer query must not be stored");
  await dispose();
});

test("a click event keeps the name GoatCounter gets", async () => {
  const { env, points, dispose } = await localEnv();
  await worker.fetch(beaconRequest({ e: "click:case/unity-catalog-data-mesh", p: "/", l: "en" }), env);
  assert.equal(points[0].blobs?.[0], "click:case/unity-catalog-data-mesh");
  assert.equal(points[0].blobs?.[3], "");
  await dispose();
});

test("the longest real slide-click name (84 characters) is accepted", async () => {
  const name = "click:talk-slides/aumenta-la-eficiencia-de-tus-pipelines-de-datos-con-apache-airflow";
  assert.equal(name.length, 84);
  const { env, points, dispose } = await localEnv();
  const res = await worker.fetch(beaconRequest({ e: name, p: "/es/", l: "es" }), env);
  assert.equal(res.status, 204);
  assert.equal(points[0].indexes?.[0], name);
  await dispose();
});

test("an event name over the 96-byte index limit is rejected", async () => {
  const { env, points, dispose } = await localEnv();
  const res = await worker.fetch(beaconRequest({ e: "a".repeat(97), p: "/", l: "en" }), env);
  assert.equal(res.status, 400);
  assert.equal(points.length, 0);
  await dispose();
});

const rejected: [string, Request, number][] = [
  ["foreign origin", beaconRequest({ e: "pageview", p: "/", l: "en" }, { Origin: "https://evil.example" }), 403],
  ["no origin", beaconRequest({ e: "pageview", p: "/", l: "en" }, { Origin: "" }), 403],
  ["malformed JSON", beaconRequest("{nope"), 400],
  ["unknown locale", beaconRequest({ e: "pageview", p: "/", l: "fr" }), 400],
  ["path without slash", beaconRequest({ e: "pageview", p: "x", l: "en" }), 400],
  ["event with spaces", beaconRequest({ e: "page view", p: "/", l: "en" }), 400],
  ["oversized body", beaconRequest({ e: "pageview", p: "/", l: "en", r: "x".repeat(3000) }), 400],
  ["GET", beaconRequest(null, {}, "GET"), 405],
];
for (const [name, req, status] of rejected) {
  test(`rejects ${name} without writing`, async () => {
    const { env, points, dispose } = await localEnv();
    const res = await worker.fetch(req, env);
    assert.equal(res.status, status);
    assert.equal(points.length, 0);
    await dispose();
  });
}

test("a bot gets 204 and nothing is written", async () => {
  const { env, points, dispose } = await localEnv();
  const res = await worker.fetch(
    beaconRequest({ e: "pageview", p: "/", l: "en" }, { "User-Agent": "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)" }),
    env
  );
  assert.equal(res.status, 204);
  assert.equal(points.length, 0);
  await dispose();
});

test("device class comes from the user agent: desktop and tablet", async () => {
  const { env, points, dispose } = await localEnv();
  await worker.fetch(
    beaconRequest({ e: "pageview", p: "/", l: "en" }, { "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15" }),
    env
  );
  await worker.fetch(
    beaconRequest({ e: "pageview", p: "/", l: "en" }, { "User-Agent": "Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1" }),
    env
  );
  assert.deepEqual(points.map((p) => p.blobs?.[5]), ["desktop", "tablet"]);
  await dispose();
});
