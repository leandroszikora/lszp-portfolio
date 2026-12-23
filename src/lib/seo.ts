interface WithTech {
  tech: string[];
}

/** Distinct technologies across the experience and case-study data, in order
    of first appearance: what the Person entity declares it knows about. */
export function knowsAboutFrom(
  experience: WithTech[],
  cases: WithTech[],
): string[] {
  return [...new Set([...experience, ...cases].flatMap((x) => x.tech))];
}

/** Employer of the job still running: `end` is "now" or absent. Upcoming
    roles have not started, so they are not an employer yet. */
export function currentEmployer(
  experience: { company: string; end?: string | null; upcoming?: boolean }[],
): string | undefined {
  return experience.find(
    (j) => !j.upcoming && (j.end == null || j.end === "now"),
  )?.company;
}
