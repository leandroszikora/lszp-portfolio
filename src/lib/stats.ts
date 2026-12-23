/* Stats for the public /stats page. Pure aggregation (`summarize`) is kept
   apart from the build-time fetch (`loadStats`) so the first can be tested
   without a network. */
import { mkdir, readFile, writeFile } from "node:fs/promises";

export interface StatsDay {
  date: string;
  pageviews: number;
  events: Record<string, number>;
  locales: Record<string, number>;
  pages: Record<string, number>;
  referrers: Record<string, number>;
}

export interface Ranked {
  key: string;
  count: number;
}

export interface Summary {
  days: { date: string; views: number }[];
  totalViews: number;
  topPages: Ranked[];
  referrers: Ranked[];
  /** Grouped by the prefixes the beacon sends: print/<lang>, click:talk…, click:lang/…. */
  events: { prints: number; talkClicks: number; languageSwitches: number };
}

const TOP = 8;

const sumByPrefix = (days: StatsDay[], prefixes: string[]): number =>
  days.reduce(
    (total, d) =>
      total +
      Object.entries(d.events).reduce(
        (n, [name, count]) => (prefixes.some((p) => name.startsWith(p)) ? n + count : n),
        0
      ),
    0
  );

const rank = (days: StatsDay[], pick: (d: StatsDay) => Record<string, number>): Ranked[] => {
  const totals = new Map<string, number>();
  for (const d of days)
    for (const [key, count] of Object.entries(pick(d))) totals.set(key, (totals.get(key) ?? 0) + count);
  return [...totals]
    .map(([key, count]) => ({ key, count }))
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key))
    .slice(0, TOP);
};

export function summarize(days: StatsDay[]): Summary {
  return {
    days: days.map((d) => ({ date: d.date, views: d.pageviews })),
    totalViews: days.reduce((n, d) => n + d.pageviews, 0),
    topPages: rank(days, (d) => d.pages),
    referrers: rank(days, (d) => d.referrers),
    events: {
      prints: sumByPrefix(days, ["print/"]),
      talkClicks: sumByPrefix(days, ["click:talk/", "click:talk-slides/"]),
      languageSwitches: sumByPrefix(days, ["click:lang/"]),
    },
  };
}

export interface LoadedStats {
  days: StatsDay[];
  /** Day (YYYY-MM-DD) these numbers were fetched from the collector. */
  asOf: string;
  /** True when the collector did not answer and the last good numbers are shown. */
  stale: boolean;
}

export const STATS_URL = "https://t.leandroszikora.dev/v1/stats";
const CACHE_FILE = ".stats-cache/last.json";

const isDays = (v: unknown): v is StatsDay[] =>
  Array.isArray(v) &&
  v.every(
    (d) =>
      d && typeof d.date === "string" && typeof d.pageviews === "number" && d.events && d.pages && d.referrers
  );

let loading: Promise<LoadedStats | null> | undefined;

/** Fetches the collector once per build. On failure it falls back to the last
    good numbers kept in `.stats-cache/` (restored between scheduled builds by
    the deploy workflow), or null when there are none yet. */
export function loadStats(now = new Date()): Promise<LoadedStats | null> {
  loading ??= (async () => {
    const today = now.toISOString().slice(0, 10);
    try {
      const res = await fetch(process.env.STATS_URL ?? STATS_URL, { signal: AbortSignal.timeout(10_000) });
      if (!res.ok) throw new Error(`collector answered ${res.status}`);
      const { days } = (await res.json()) as { days: unknown };
      if (!isDays(days)) throw new Error("collector answered an unexpected shape");
      const fresh = { days, asOf: today, stale: false };
      await mkdir(".stats-cache", { recursive: true });
      await writeFile(CACHE_FILE, JSON.stringify(fresh));
      return fresh;
    } catch (err) {
      console.warn(`[stats] ${(err as Error).message}; using the last numbers if any`);
      try {
        const last = JSON.parse(await readFile(CACHE_FILE, "utf8"));
        if (isDays(last.days) && typeof last.asOf === "string") return { days: last.days, asOf: last.asOf, stale: true };
      } catch {}
      return null;
    }
  })();
  return loading;
}
