import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

import * as schema from "./schema";

const url = process.env.POSTGRES_URL;
if (!url) {
  throw new Error(
    "POSTGRES_URL is not set. It must be Supabase's transaction-mode pooler (port 6543).",
  );
}

// Next dev HMR re-evaluates this module on every reload; cache the client on
// globalThis so reloads reuse one pool instead of leaking connections.
const globalForDb = globalThis as unknown as {
  __historioPgClient?: ReturnType<typeof postgres>;
};

// `prepare: false` is required — Supavisor's transaction mode doesn't support
// prepared statements. `max` must exceed the CLI's highlight concurrency
// (scripts/lib/process-inline.mts). Merges waiting on the per-user insight
// lock hold no connection (they retry a try-lock), but the ones running do.
const client =
  globalForDb.__historioPgClient ?? postgres(url, { prepare: false, max: 15 });

if (process.env.NODE_ENV !== "production") {
  globalForDb.__historioPgClient = client;
}

export const db = drizzle(client, { schema });
