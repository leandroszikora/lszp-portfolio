import type { APIRoute } from "astro";
import profile from "../data/en/profile.json";
import casesData from "../data/en/cases.json";
import speaking from "../data/en/speaking.json";
import { localeAbsUrl } from "../i18n/locales";

// Generated from the English data only: llms.txt is a single root file, and
// English is the primary locale. Format: https://llmstxt.org
export const GET: APIRoute = ({ site }) => {
  const home = localeAbsUrl("en", site, "");
  const caseLines = casesData.cases.map(
    (c) =>
      `- [${c.title}](${localeAbsUrl("en", site, `cases/${c.slug}/`)}): ${c.summary}`,
  );
  const talkLines = speaking.map(
    (t) =>
      `- ${t.url ? `[${t.title}](${t.url})` : t.title}: ${t.where}, ${t.date} (${t.language}). ${t.description}`,
  );
  const body = [
    `# ${profile.name}`,
    "",
    `> ${profile.role} in ${profile.location}. ${profile.tagline}`,
    "",
    `The site is also published in Spanish (${localeAbsUrl("es", site, "")}) and Catalan (${localeAbsUrl("ca", site, "")}).`,
    "",
    "## About",
    "",
    `- [Portfolio](${home}): ${profile.headline}`,
    `- [LinkedIn](${profile.linkedin})`,
    `- [GitHub](${profile.github})`,
    `- [Source of this site](${profile.repo})`,
    "",
    "## Case studies",
    "",
    ...caseLines,
    "",
    "## Talks",
    "",
    ...talkLines,
    "",
  ].join("\n");
  return new Response(body, {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
};
