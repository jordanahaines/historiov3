import { start } from "workflow/api";

import {
  claimReadwiseSyncSlot,
  updateIngestionEvent,
} from "@/lib/authz/ingestion-events";
import { readwiseSyncWorkflow } from "@/lib/workflows/readwise-sync";

export type StartReadwiseSyncResult =
  | { started: true; ingestionEventId: string }
  | {
      started: false;
      reason: "not_connected" | "needs_reconnect" | "already_running";
      ingestionEventId?: string;
    };

/**
 * Starts a Readwise sync for one user unless one is already running (one sync
 * per user at a time). Used by "Sync now", the wizard's first import and the
 * daily schedule.
 */
export async function startReadwiseSync(
  userId: string,
): Promise<StartReadwiseSyncResult> {
  const slot = await claimReadwiseSyncSlot(userId);
  if (!slot.ok) {
    return {
      started: false,
      reason: slot.reason,
      ingestionEventId: slot.ingestionEventId,
    };
  }
  try {
    await start(readwiseSyncWorkflow, [
      { ingestionEventId: slot.event.id, userId },
    ]);
  } catch (error) {
    // Free the slot so the next attempt isn't blocked by a run that never began.
    await updateIngestionEvent(slot.event.id, {
      status: "failed",
      error: "Couldn't start the sync.",
      completedAt: new Date(),
    });
    throw error;
  }
  return { started: true, ingestionEventId: slot.event.id };
}
