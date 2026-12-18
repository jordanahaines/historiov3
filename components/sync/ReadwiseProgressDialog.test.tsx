// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getSyncProgressAction = vi.fn();
const refresh = vi.fn();
vi.mock("@/app/(app)/sync/readwise-actions", () => ({ getSyncProgressAction }));
const router = { refresh };
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const { ReadwiseProgressDialog } =
  await import("@/components/sync/ReadwiseProgressDialog");

const progress = (over = {}) => ({
  status: "processing",
  error: null,
  found: 10,
  imported: 4,
  alreadyInLibrary: 6,
  failed: 0,
  ...over,
});

const POLL = 20;

beforeEach(() => {
  vi.clearAllMocks();
});
afterEach(cleanup);

function dialog(id: string | null, onClose = vi.fn()) {
  return (
    <ReadwiseProgressDialog
      ingestionEventId={id}
      onClose={onClose}
      pollIntervalMs={POLL}
    />
  );
}

describe("ReadwiseProgressDialog", () => {
  it("keeps polling after one poll fails", async () => {
    getSyncProgressAction
      .mockRejectedValueOnce(new Error("network blip"))
      .mockResolvedValue(progress({ imported: 7 }));
    render(dialog("ev-1"));
    await waitFor(() => expect(screen.getByText("7")).toBeTruthy());
    expect(getSyncProgressAction.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it("stays closed without a sync and polls nothing", async () => {
    render(dialog(null));
    await new Promise((r) => setTimeout(r, POLL * 3));
    expect(screen.queryByText("Importing from Readwise")).toBeNull();
    expect(getSyncProgressAction).not.toHaveBeenCalled();
  });

  it("shows live counts and keeps polling while the sync runs, then stops", async () => {
    // Each poll waits until the test answers it, so every step is observable.
    const answers: Array<(value: unknown) => void> = [];
    getSyncProgressAction.mockImplementation(
      () => new Promise((resolve) => answers.push(resolve)),
    );
    render(dialog("ev-1"));
    await waitFor(() => expect(answers).toHaveLength(1));
    expect(getSyncProgressAction).toHaveBeenCalledWith("ev-1");

    answers[0](progress());
    expect(await screen.findByText("Importing from Readwise")).toBeTruthy();
    expect(await screen.findByText("4")).toBeTruthy();
    expect(screen.getByText("6")).toBeTruthy();

    await waitFor(() => expect(answers).toHaveLength(2));
    answers[1](progress({ imported: 9, alreadyInLibrary: 11 }));
    expect(await screen.findByText("9")).toBeTruthy();
    expect(screen.getByText("11")).toBeTruthy();
    expect(refresh).not.toHaveBeenCalled();

    await waitFor(() => expect(answers).toHaveLength(3));
    answers[2](
      progress({ status: "completed", imported: 12, alreadyInLibrary: 11 }),
    );
    expect(await screen.findByText("Import complete")).toBeTruthy();
    expect(screen.getByText("12")).toBeTruthy();
    // Finished: the page behind is refreshed once and polling stops.
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    await new Promise((r) => setTimeout(r, POLL * 5));
    expect(answers).toHaveLength(3);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("shows the Failed count only when something failed", async () => {
    getSyncProgressAction.mockResolvedValue(progress());
    const first = render(dialog("ev-1"));
    await screen.findByText("4");
    expect(screen.queryByText("Failed")).toBeNull();
    first.unmount();

    getSyncProgressAction.mockResolvedValue(progress({ failed: 3 }));
    render(dialog("ev-2"));
    expect(await screen.findByText("Failed")).toBeTruthy();
    expect(screen.getByText("3")).toBeTruthy();
  });

  it("shows the error when the sync failed", async () => {
    getSyncProgressAction.mockResolvedValue(
      progress({
        status: "failed",
        error: "Readwise rejected the access token",
      }),
    );
    render(dialog("ev-1"));
    expect(await screen.findByText("Import failed")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toMatch(
      /rejected the access token/,
    );
  });

  it("can be closed while the import continues", async () => {
    getSyncProgressAction.mockResolvedValue(progress());
    const onClose = vi.fn();
    render(dialog("ev-1", onClose));
    expect(await screen.findByText(/The import keeps running/)).toBeTruthy();
    fireEvent.click(screen.getByText("Close", { selector: "button" }));
    expect(onClose).toHaveBeenCalled();
  });
});
