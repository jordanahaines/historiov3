"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import {
  deleteReadwiseConnection,
  getReadwiseConnectionForSync,
  replaceReadwiseToken,
  saveReadwiseConnection,
  updateReadwiseSettings,
} from "@/lib/authz/import-connections";
import {
  getSyncProgressForViewer,
  type SyncProgress,
} from "@/lib/authz/ingestion-events";
import { getViewer } from "@/lib/authz/viewer";
import {
  createReadwiseClient,
  READWISE_CATEGORIES,
  ReadwiseUnavailableError,
  type CategoryCounts,
} from "@/lib/ingestion/readwise";
import { startReadwiseSync } from "@/lib/sync/start-readwise-sync";

/*
 * Server actions behind the Readwise setup wizard and the Readwise row. The
 * access token is accepted from the browser only while the user is typing it
 * (the wizard), is encrypted on save, and is never returned to the client.
 */

type Failure = { ok: false; error: string };

const NOT_SIGNED_IN: Failure = { ok: false, error: "You're not signed in." };
const tokenSchema = z.string().trim().min(8).max(200);
const kindsSchema = z
  .array(z.enum(READWISE_CATEGORIES))
  .min(1, "Pick at least one kind to import.");
const settingsSchema = z.object({
  kinds: kindsSchema,
  dailySync: z.boolean(),
});

const OUTAGE: Failure = {
  ok: false,
  error: "Couldn't reach Readwise. Try again in a minute.",
};
const BAD_TOKEN: Failure = {
  ok: false,
  error: "Readwise didn't accept that token. Check it and try again.",
};

/** Validates a token with Readwise and returns the viewer's per-kind counts. Saves nothing. */
export async function checkReadwiseTokenAction(
  token: string,
): Promise<{ ok: true; counts: CategoryCounts } | Failure> {
  const viewer = await getViewer();
  if (!viewer) return NOT_SIGNED_IN;
  const parsed = tokenSchema.safeParse(token);
  if (!parsed.success) return BAD_TOKEN;

  const client = createReadwiseClient(parsed.data);
  try {
    if (!(await client.validateToken())) return BAD_TOKEN;
    return { ok: true, counts: await client.countByCategory() };
  } catch (error) {
    if (error instanceof ReadwiseUnavailableError) return OUTAGE;
    return OUTAGE;
  }
}

/** Per-kind counts using the stored token, for the Settings dialog. */
export async function getReadwiseCountsAction(): Promise<
  { ok: true; counts: CategoryCounts } | Failure
> {
  const viewer = await getViewer();
  if (!viewer) return NOT_SIGNED_IN;
  const connection = await getReadwiseConnectionForSync(viewer.id);
  if (!connection) return { ok: false, error: "Readwise isn't connected." };
  try {
    return {
      ok: true,
      counts: await createReadwiseClient(connection.token).countByCategory(),
    };
  } catch {
    return OUTAGE;
  }
}

/** Saves the connection (re-validating the token) and starts the first import. */
export async function connectReadwiseAction(input: {
  token: string;
  kinds: string[];
  dailySync: boolean;
}): Promise<{ ok: true; ingestionEventId: string } | Failure> {
  const viewer = await getViewer();
  if (!viewer) return NOT_SIGNED_IN;
  const token = tokenSchema.safeParse(input.token);
  const settings = settingsSchema.safeParse(input);
  if (!token.success) return BAD_TOKEN;
  if (!settings.success) {
    return {
      ok: false,
      error: settings.error.issues[0]?.message ?? "Invalid settings.",
    };
  }

  try {
    if (!(await createReadwiseClient(token.data).validateToken())) {
      return BAD_TOKEN;
    }
  } catch {
    return OUTAGE;
  }

  // Nothing is saved until the token has been validated.
  await saveReadwiseConnection(viewer.id, {
    token: token.data,
    ...settings.data,
  });
  const started = await startReadwiseSync(viewer.id);
  revalidatePath("/sync");
  if (started.started || started.reason === "already_running") {
    return { ok: true, ingestionEventId: started.ingestionEventId! };
  }
  return { ok: false, error: "Couldn't start the import." };
}

/** "Sync now": runs one sync immediately (joins the one already running, if any). */
export async function syncReadwiseNowAction(): Promise<
  { ok: true; ingestionEventId: string } | Failure
> {
  const viewer = await getViewer();
  if (!viewer) return NOT_SIGNED_IN;
  const started = await startReadwiseSync(viewer.id);
  revalidatePath("/sync");
  if (started.started || started.reason === "already_running") {
    return { ok: true, ingestionEventId: started.ingestionEventId! };
  }
  return {
    ok: false,
    error:
      started.reason === "needs_reconnect"
        ? "Readwise needs to be reconnected first."
        : "Readwise isn't connected.",
  };
}

/** Polled by the import dialog for live counts. Scoped to the viewer's own syncs. */
export async function getSyncProgressAction(
  ingestionEventId: string,
): Promise<SyncProgress | null> {
  const viewer = await getViewer();
  if (!viewer) return null;
  if (!z.string().uuid().safeParse(ingestionEventId).success) return null;
  return getSyncProgressForViewer(viewer.id, ingestionEventId);
}

export async function updateReadwiseSettingsAction(input: {
  kinds: string[];
  dailySync: boolean;
}): Promise<{ ok: true } | Failure> {
  const viewer = await getViewer();
  if (!viewer) return NOT_SIGNED_IN;
  const settings = settingsSchema.safeParse(input);
  if (!settings.success) {
    return {
      ok: false,
      error: settings.error.issues[0]?.message ?? "Invalid settings.",
    };
  }
  const saved = await updateReadwiseSettings(viewer.id, settings.data);
  revalidatePath("/sync");
  return saved
    ? { ok: true }
    : { ok: false, error: "Readwise isn't connected." };
}

/** Replaces the stored token (Settings, or "Reconnect" after a revoked token). */
export async function replaceReadwiseTokenAction(
  token: string,
): Promise<{ ok: true } | Failure> {
  const viewer = await getViewer();
  if (!viewer) return NOT_SIGNED_IN;
  const parsed = tokenSchema.safeParse(token);
  if (!parsed.success) return BAD_TOKEN;
  try {
    if (!(await createReadwiseClient(parsed.data).validateToken())) {
      return BAD_TOKEN;
    }
  } catch {
    return OUTAGE;
  }
  const saved = await replaceReadwiseToken(viewer.id, parsed.data);
  revalidatePath("/sync");
  return saved
    ? { ok: true }
    : { ok: false, error: "Readwise isn't connected." };
}

/** Deletes the stored token and stops syncing. Imported data stays. */
export async function disconnectReadwiseAction(): Promise<
  { ok: true } | Failure
> {
  const viewer = await getViewer();
  if (!viewer) return NOT_SIGNED_IN;
  await deleteReadwiseConnection(viewer.id);
  revalidatePath("/sync");
  return { ok: true };
}
