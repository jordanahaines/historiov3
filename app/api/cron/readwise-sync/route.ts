import { timingSafeEqual } from "node:crypto";

import { listDailyReadwiseUserIds } from "@/lib/authz/import-connections";
import { startReadwiseSync } from "@/lib/sync/start-readwise-sync";

/** Constant-time comparison, so the secret can't be guessed from response timing. */
function isAuthorized(request: Request, secret: string): boolean {
  const expected = Buffer.from(`Bearer ${secret}`);
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/**
 * Daily Readwise sync, called by the `readwise-daily-sync` schedule in
 * vercel.json. Starts one sync workflow per connected user with daily sync on
 * (a user whose sync is still running, or whose token needs reconnecting, is
 * skipped). The route is public, so it requires the CRON_SECRET bearer token.
 */
export async function GET(request: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    console.error("CRON_SECRET not set");
    return new Response("Server misconfigured", { status: 500 });
  }
  if (!isAuthorized(request, secret)) {
    return new Response("Unauthorized", { status: 401 });
  }

  const userIds = await listDailyReadwiseUserIds();
  const counts = { started: 0, skipped: 0, failed: 0 };
  for (const userId of userIds) {
    try {
      const result = await startReadwiseSync(userId);
      if (result.started) counts.started += 1;
      else counts.skipped += 1;
    } catch (error) {
      // One user's failure must not stop the others; never log tokens (none are in scope here).
      counts.failed += 1;
      console.error(`Readwise daily sync failed to start for ${userId}`, error);
    }
  }
  return Response.json({ ok: true, users: userIds.length, ...counts });
}
