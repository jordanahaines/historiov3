"use client";

import { useRef, useState, type Dispatch, type SetStateAction } from "react";

import type { ActionResult } from "@/components/library/library-actions";
import { applyInsightStatus } from "@/lib/library/apply-insight-status";
import type { InsightStatus, LibraryData } from "@/lib/library/types";

type StatusActions = {
  hideInsight: (insightId: string) => Promise<ActionResult>;
  restoreInsight: (insightId: string) => Promise<ActionResult>;
};

/**
 * Hide / restore an insight optimistically and roll back with an inline error
 * if the server refuses. Shared by the Library and the Map & Timeline page.
 * `inFlight` lists changes still being saved, so a reload can keep them.
 */
export function useInsightStatus(
  actions: StatusActions,
  data: LibraryData,
  setData: Dispatch<SetStateAction<LibraryData>>,
) {
  // Insight id -> the status a hide/restore request is currently saving.
  const inFlight = useRef(new Map<string, InsightStatus>());
  const [errors, setErrors] = useState<Record<string, string>>({});

  async function changeStatus(id: string, status: InsightStatus) {
    // One request per insight at a time, so a late failure can't undo a newer change.
    if (inFlight.current.has(id)) return;
    // Already in the requested state (stale click): nothing to change or roll back.
    if (data.insights.find((insight) => insight.id === id)?.status === status)
      return;
    inFlight.current.set(id, status);
    const inverse: InsightStatus = status === "hidden" ? "published" : "hidden";
    setErrors((current) =>
      Object.fromEntries(Object.entries(current).filter(([key]) => key !== id)),
    );
    setData((current) => applyInsightStatus(current, id, status));
    let error: string | null = null;
    try {
      const result = await (status === "hidden"
        ? actions.hideInsight(id)
        : actions.restoreInsight(id));
      if (!result.ok) error = result.error;
    } catch {
      error = "Couldn't update this insight. Try again.";
    }
    if (error) {
      const message = error;
      setData((current) => applyInsightStatus(current, id, inverse));
      setErrors((current) => ({ ...current, [id]: message }));
    }
    inFlight.current.delete(id);
  }

  return { errors, inFlight, changeStatus };
}
