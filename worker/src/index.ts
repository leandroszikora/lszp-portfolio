import { handleCollect, type Env } from "./collect.ts";
import { handleStats } from "./stats.ts";
import { runDaily } from "./cron.ts";

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname === "/e") return handleCollect(request, env);
    if (pathname === "/v1/stats") return handleStats(request, env);
    return new Response("Not found", { status: 404 });
  },
  // Awaited so a failed day marks the cron run failed instead of vanishing.
  async scheduled(_event: ScheduledController, env: Env): Promise<void> {
    await runDaily(env);
  },
} satisfies ExportedHandler<Env>;
