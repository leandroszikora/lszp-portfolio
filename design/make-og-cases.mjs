// Renders public/og/<locale>/<slug>.png (1200x630) for every case study in
// every locale, from design/og-case.html. Run from the repo root:
//   node design/make-og-cases.mjs
// Needs Google Chrome (override the binary with CHROME=/path/to/chrome).
// Re-run after changing a case title, year or context label, or the template.
import { readFileSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

const chrome =
  process.env.CHROME ??
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const template = pathToFileURL(resolve("design/og-case.html")).href;

for (const locale of ["en", "es", "ca"]) {
  const { cases } = JSON.parse(
    readFileSync(`src/data/${locale}/cases.json`, "utf8"),
  );
  mkdirSync(`public/og/${locale}`, { recursive: true });
  for (const c of cases) {
    const url = new URL(template);
    url.searchParams.set("title", c.title);
    url.searchParams.set("kicker", `${c.year} · ${c.contextLabel}`);
    execFileSync(
      chrome,
      [
        "--headless=new",
        "--disable-gpu",
        `--screenshot=public/og/${locale}/${c.slug}.png`,
        "--window-size=1200,630",
        "--hide-scrollbars",
        url.href,
      ],
      { stdio: "ignore" },
    );
    console.log(`${locale}/${c.slug}`);
  }
}
