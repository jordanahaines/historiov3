import { describe, expect, it } from "vitest";
import { start } from "workflow/api";
import { getWorld } from "workflow/runtime";

import {
  emptyExportSyncWorkflow,
  paginatedSyncWorkflow,
  rateLimitedSyncWorkflow,
  revokedTokenSyncWorkflow,
} from "./__fixtures__/readwise-sync-fixtures";

async function stepNames(runId: string): Promise<string[]> {
  const world = await getWorld();
  const { data } = await world.steps.list({ runId });
  return data.map((step) => step.stepName.split("//").at(-1) ?? step.stepName);
}

describe("Readwise sync orchestration", () => {
  it("pages through the export until there is no cursor, then starts highlights and completes", async () => {
    const run = await start(paginatedSyncWorkflow, ["ev-1"]);

    await expect(run.returnValue).resolves.toEqual({
      ingestionEventId: "ev-1",
      highlightsFound: 6,
      highlightWorkflowsStarted: 5,
    });
    const names = await stepNames(run.runId);
    // Two scan pages find the recent highlights, then the import pages through.
    expect(names.filter((n) => n === "scanTwoPages")).toHaveLength(2);
    expect(names.filter((n) => n === "importThreePages")).toHaveLength(3);
    expect(names).toEqual(
      expect.arrayContaining(["begin", "startHighlightWorkflows", "complete"]),
    );
    expect(names).not.toContain("fail");
  });

  it("retries a rate-limited page after the stated delay and still completes", async () => {
    const run = await start(rateLimitedSyncWorkflow, ["ev-2"]);

    await expect(run.returnValue).resolves.toMatchObject({
      highlightsFound: 4,
    });
    await expect(run.status).resolves.toBe("completed");
  });

  it("marks the sync failed, without retrying, when the token is revoked", async () => {
    const run = await start(revokedTokenSyncWorkflow, ["ev-3"]);

    await expect(run.returnValue).rejects.toThrow();
    await expect(run.status).resolves.toBe("failed");
    const names = await stepNames(run.runId);
    expect(names.filter((n) => n === "importRevoked")).toHaveLength(1);
    expect(names).toContain("fail");
    expect(names).not.toContain("complete");
  });

  it("imports nothing, but still completes, when the export has no highlights", async () => {
    const run = await start(emptyExportSyncWorkflow, ["ev-4"]);

    await expect(run.returnValue).resolves.toMatchObject({
      highlightsFound: 0,
    });
    const names = await stepNames(run.runId);
    expect(names).not.toContain("importThreePages");
    expect(names).toContain("complete");
  });
});
