export interface Env {
  EVENTS: AnalyticsEngineDataset;
  DB: D1Database;
  BRONZE: R2Bucket;
  ALLOWED_ORIGINS: string;
  DATASET: string;
  ACCOUNT_ID: string;
  SQL_API_BASE: string;
  // Account Analytics read token; set as a Worker secret by the deploy workflow.
  ANALYTICS_SQL_TOKEN: string;
}

export const LOCALES = ["en", "es", "ca"];
const MAX_BODY = 2048;
// Event names are the paths GoatCounter already gets ("case/slug",
// "ext/email-footer", "print/en") behind a "click:" or "print" prefix.
// ASCII only, so 96 characters is the Analytics Engine index limit of 96 bytes;
// real slide-click names reach 84.
const EVENT_RE = /^[a-z0-9][a-z0-9:/_.-]{0,95}$/;
const BOT_RE = /bot|crawl|spider|slurp|headless|lighthouse|preview|curl|wget|python|node-fetch|monitor/i;

export type Device = "mobile" | "tablet" | "desktop";

/** Class only: the user agent itself is never stored. Returns null for bots. */
export function deviceClass(ua: string): Device | null {
  if (!ua || BOT_RE.test(ua)) return null;
  if (/ipad|tablet|playbook|silk/i.test(ua) || (/android/i.test(ua) && !/mobile/i.test(ua))) return "tablet";
  if (/mobi|iphone|ipod|android/i.test(ua)) return "mobile";
  return "desktop";
}

/** Host only: the referrer's path and query can carry personal data. */
export function referrerHost(raw: unknown): string {
  if (typeof raw !== "string" || raw === "") return "";
  try {
    return new URL(raw).hostname.slice(0, 100);
  } catch {
    return "";
  }
}

export interface Beacon {
  event: string;
  path: string;
  locale: string;
  referrer: string;
}

/** Validates the beacon body; null when anything is off. */
export function parseBeacon(text: string): Beacon | null {
  if (text.length > MAX_BODY) return null;
  let j: any;
  try {
    j = JSON.parse(text);
  } catch {
    return null;
  }
  if (!j || typeof j !== "object") return null;
  const { e, p, l, r } = j;
  if (typeof e !== "string" || !EVENT_RE.test(e)) return null;
  if (typeof p !== "string" || !p.startsWith("/") || p.length > 200) return null;
  if (typeof l !== "string" || !LOCALES.includes(l)) return null;
  return { event: e, path: p, locale: l, referrer: referrerHost(r) };
}

export function allowedOrigin(env: Env, origin: string | null): string | null {
  if (!origin) return null;
  return env.ALLOWED_ORIGINS.split(",").includes(origin) ? origin : null;
}

export async function handleCollect(request: Request, env: Env): Promise<Response> {
  const origin = allowedOrigin(env, request.headers.get("Origin"));
  if (!origin) return new Response(null, { status: 403 });
  const cors = { "Access-Control-Allow-Origin": origin, Vary: "Origin" };
  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: { ...cors, "Access-Control-Allow-Methods": "POST", "Access-Control-Allow-Headers": "content-type" },
    });
  }
  if (request.method !== "POST") return new Response(null, { status: 405, headers: cors });

  const device = deviceClass(request.headers.get("User-Agent") ?? "");
  // Bots get the same answer as people so they learn nothing about the filter.
  if (!device) return new Response(null, { status: 204, headers: cors });

  const beacon = parseBeacon(await request.text());
  if (!beacon) return new Response(null, { status: 400, headers: cors });

  const country = (request.cf?.country as string | undefined) ?? "";
  env.EVENTS.writeDataPoint({
    indexes: [beacon.event],
    blobs: [beacon.event, beacon.path, beacon.locale, beacon.referrer, country, device],
    doubles: [1],
  });
  return new Response(null, { status: 204, headers: cors });
}
