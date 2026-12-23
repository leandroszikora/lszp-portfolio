// Intent: PORT-43 collector — Base.astro beacon is failure-tolerant, skipped on
// localhost and for navigator.webdriver, and sends the events GoatCounter gets.
// Reads the built page (run `npm run build` first); the browser is simulated.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import vm from "node:vm";

const html = readFileSync(join(import.meta.dirname, "..", "..", "dist", "es", "index.html"), "utf8");
const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((s) => s.includes("sendBeacon"))!;

type Listener = (ev: any) => void;

function run(opts: { hostname?: string; webdriver?: boolean; referrer?: string; sendBeacon?: any; fetchThrows?: boolean } = {}) {
  const sent: { url: string; body: any }[] = [];
  const listeners: Record<string, Listener> = {};
  const record = (url: string, blob: any) => sent.push({ url, body: blob.text });
  class FakeBlob {
    text: string;
    constructor(parts: string[]) {
      this.text = parts.join("");
    }
  }
  const win: any = {
    addEventListener: (t: string, f: Listener) => (listeners[t] = f),
  };
  const doc = {
    referrer: opts.referrer ?? "",
    documentElement: { lang: "es" },
    addEventListener: (t: string, f: Listener) => (listeners["doc:" + t] = f),
  };
  const ctx = vm.createContext({
    location: { hostname: opts.hostname ?? "leandroszikora.dev", pathname: "/es/" },
    navigator: {
      webdriver: opts.webdriver ?? false,
      sendBeacon: "sendBeacon" in opts ? opts.sendBeacon : (u: string, b: any) => (record(u, b), true),
    },
    document: doc,
    window: win,
    Blob: FakeBlob,
    URL,
    fetch: (u: string, init: any) => {
      if (opts.fetchThrows) throw new Error("offline");
      sent.push({ url: u, body: init.body });
      return Promise.resolve();
    },
  });
  vm.runInContext(script, ctx);
  return {
    // Read lazily: events fired after run() returns must show up too.
    get sent() {
      return sent.map((s) => ({ url: s.url, body: JSON.parse(s.body) }));
    },
    listeners,
  };
}

const URL_ = "https://t.leandroszikora.dev/e";

test("sends a pageview with locale and only an off-site referrer", () => {
  const { sent } = run({ referrer: "https://www.linkedin.com/in/someone?x=1" });
  assert.deepEqual(sent, [{ url: URL_, body: { e: "pageview", p: "/es/", l: "es", r: "https://www.linkedin.com/in/someone?x=1" } }]);
  assert.deepEqual(run({ referrer: "https://leandroszikora.dev/" }).sent[0].body.r, "");
});

test("sends the click name GoatCounter gets and the print event", () => {
  const page = run();
  const { listeners } = page;
  listeners["doc:click"]({ target: { closest: () => ({ getAttribute: () => "case/Unity-Catalog" }) } });
  listeners["doc:click"]({ target: { closest: () => null } });
  listeners["beforeprint"]({});
  assert.deepEqual(page.sent.slice(1).map((s) => s.body.e), ["click:case/unity-catalog", "print/es"]);
});

test("sends nothing on localhost or for an automated browser", () => {
  assert.deepEqual(run({ hostname: "localhost" }).sent, []);
  assert.deepEqual(run({ hostname: "127.0.0.1" }).sent, []);
  assert.deepEqual(run({ webdriver: true }).sent, []);
});

test("a failing sendBeacon or fetch breaks nothing", () => {
  assert.doesNotThrow(() => run({ sendBeacon: () => { throw new Error("blocked"); } }));
  assert.doesNotThrow(() => run({ sendBeacon: undefined, fetchThrows: true }));
  assert.equal(run({ sendBeacon: undefined }).sent[0].url, URL_);
});
