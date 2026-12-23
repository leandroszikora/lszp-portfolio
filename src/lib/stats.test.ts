// Intent: PORT-45 stats page — daily views, top pages, referrer sites and the
// three event groups (CV prints, talk clicks, language switches) are summed
// from GET /v1/stats days using the event names the beacon sends.
import { test } from "node:test";
import assert from "node:assert/strict";
import { summarize, type StatsDay } from "./stats.ts";

const day = (date: string, p: Partial<StatsDay>): StatsDay => ({
  date, pageviews: 0, events: {}, locales: {}, pages: {}, referrers: {}, ...p,
});

test("sums views, ranks pages and referrers, and groups the beacon's event names", () => {
  const s = summarize([
    day("2026-12-01", {
      pageviews: 6,
      pages: { "/": 4, "/es/": 2 },
      referrers: { "news.ycombinator.com": 3 },
      events: { pageview: 6, "print/en": 1, "click:talk/dbx-summit": 2, "click:lang/en-to-es": 1 },
    }),
    day("2026-12-02", {
      pageviews: 3,
      pages: { "/": 1, "/cases/a/": 2 },
      referrers: { "news.ycombinator.com": 1, "linkedin.com": 2 },
      events: { pageview: 3, "print/es": 2, "click:talk-slides/dbx-summit": 1, "click:lang/es-to-ca": 1, "click:case/a": 5 },
    }),
  ]);
  assert.equal(s.totalViews, 9);
  assert.deepEqual(s.days, [{ date: "2026-12-01", views: 6 }, { date: "2026-12-02", views: 3 }]);
  assert.deepEqual(s.topPages, [
    { key: "/", count: 5 }, { key: "/cases/a/", count: 2 }, { key: "/es/", count: 2 },
  ]);
  assert.deepEqual(s.referrers, [
    { key: "news.ycombinator.com", count: 4 }, { key: "linkedin.com", count: 2 },
  ]);
  assert.deepEqual(s.events, { prints: 3, talkClicks: 3, languageSwitches: 2 });
});

test("an empty list gives zeros, not errors", () => {
  assert.deepEqual(summarize([]), {
    days: [], totalViews: 0, topPages: [], referrers: [],
    events: { prints: 0, talkClicks: 0, languageSwitches: 0 },
  });
});
