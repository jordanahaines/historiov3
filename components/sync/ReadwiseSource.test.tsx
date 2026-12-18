// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const syncReadwiseNowAction = vi.fn();
const disconnectReadwiseAction = vi.fn();
const getSyncProgressAction = vi.fn();
const getReadwiseCountsAction = vi.fn();
const checkReadwiseTokenAction = vi.fn();
const connectReadwiseAction = vi.fn();
const updateReadwiseSettingsAction = vi.fn();
const replaceReadwiseTokenAction = vi.fn();
const refresh = vi.fn();
const router = { refresh };
vi.mock("@/app/(app)/sync/readwise-actions", () => ({
  syncReadwiseNowAction,
  disconnectReadwiseAction,
  getSyncProgressAction,
  getReadwiseCountsAction,
  checkReadwiseTokenAction,
  connectReadwiseAction,
  updateReadwiseSettingsAction,
  replaceReadwiseTokenAction,
}));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const { ReadwiseSource } = await import("@/components/sync/ReadwiseSource");

const active = {
  status: "active" as const,
  statusReason: null,
  kinds: ["books", "articles"],
  dailySync: true,
  lastSyncedAt: new Date("2026-11-09T14:02:00Z"),
};
const lastSync = {
  at: "2026-11-09T14:02:00Z",
  status: "completed" as const,
  error: null,
  imported: 12,
  alreadyInLibrary: 30,
};

beforeEach(() => {
  vi.clearAllMocks();
  getSyncProgressAction.mockResolvedValue(null);
  getReadwiseCountsAction.mockResolvedValue({ ok: false, error: "x" });
});
afterEach(cleanup);

const row = (props: Parameters<typeof ReadwiseSource>[0]) =>
  render(
    <ul>
      <ReadwiseSource {...props} />
    </ul>,
  );

describe("ReadwiseSource", () => {
  it("not connected: shows Not connected and an enabled Connect that opens the wizard", () => {
    row({ connection: null, lastSync: null });
    expect(screen.getByText("Not connected")).toBeTruthy();
    expect(screen.queryByText("Coming soon")).toBeNull();
    const connect = screen.getByRole("button", {
      name: "Connect",
    }) as HTMLButtonElement;
    expect(connect.disabled).toBe(false);
    fireEvent.click(connect);
    expect(screen.getByText("Connect Readwise")).toBeTruthy();
  });

  it("connected: shows Active, daily sync, the last sync and its counts", () => {
    row({ connection: active, lastSync });
    expect(
      screen.getByText(
        "Active · synced daily · last sync 11/09/26 02:02p · 12 new, 30 already in library",
      ),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sync now" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Settings" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Disconnect" })).toBeTruthy();
  });

  it("says synced manually when daily sync is off, and handles no sync yet", () => {
    row({ connection: { ...active, dailySync: false }, lastSync: null });
    expect(
      screen.getByText("Active · synced manually · no sync yet"),
    ).toBeTruthy();
  });

  it("shows a running sync as syncing", () => {
    row({
      connection: active,
      lastSync: { ...lastSync, status: "processing" },
    });
    expect(screen.getByText(/syncing since 11\/09\/26 02:02p/)).toBeTruthy();
  });

  it("shows the error of a failed last sync", () => {
    row({
      connection: active,
      lastSync: {
        ...lastSync,
        status: "failed",
        error: "Couldn't reach Readwise",
      },
    });
    expect(
      screen.getByText(/Last sync failed: Couldn't reach Readwise/),
    ).toBeTruthy();
  });

  it("Sync now starts a sync and follows it in the progress dialog", async () => {
    syncReadwiseNowAction.mockResolvedValue({
      ok: true,
      ingestionEventId: "ev-9",
    });
    row({ connection: active, lastSync });
    fireEvent.click(screen.getByRole("button", { name: "Sync now" }));
    expect(await screen.findByText("Importing from Readwise")).toBeTruthy();
    expect(getSyncProgressAction).toHaveBeenCalledWith("ev-9");
  });

  it("shows why Sync now could not start", async () => {
    syncReadwiseNowAction.mockResolvedValue({
      ok: false,
      error: "Readwise needs to be reconnected first.",
    });
    row({ connection: active, lastSync });
    fireEvent.click(screen.getByRole("button", { name: "Sync now" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(
      /reconnected first/,
    );
  });

  it("Settings opens the settings dialog with the saved kinds", async () => {
    row({ connection: active, lastSync });
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    expect(await screen.findByText("Readwise settings")).toBeTruthy();
    const boxes = screen.getAllByRole("checkbox") as HTMLInputElement[];
    expect(boxes.map((b) => b.checked)).toEqual([
      true,
      true,
      false,
      false,
      false,
    ]);
  });

  it("Disconnect asks first, then deletes the connection", async () => {
    disconnectReadwiseAction.mockResolvedValue({ ok: true });
    row({ connection: active, lastSync });
    fireEvent.click(screen.getByRole("button", { name: "Disconnect" }));
    expect(disconnectReadwiseAction).not.toHaveBeenCalled();
    expect(screen.getByText(/stored token is deleted/)).toBeTruthy();
    expect(screen.getByText(/already imported stay/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Yes, disconnect" }));
    await waitFor(() => expect(disconnectReadwiseAction).toHaveBeenCalled());
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("Cancel keeps the connection", () => {
    row({ connection: active, lastSync });
    fireEvent.click(screen.getByRole("button", { name: "Disconnect" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(disconnectReadwiseAction).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("needs reconnect: shows the reason and a Reconnect link, not Sync now", async () => {
    row({
      connection: {
        ...active,
        status: "needs_reconnect",
        statusReason:
          "Readwise rejected your access token. Reconnect to resume syncing.",
      },
      lastSync,
    });
    expect(
      screen.getAllByText(/rejected your access token/).length,
    ).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "Sync now" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Reconnect" }));
    expect(await screen.findByText("Reconnect Readwise")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Replace token" })).toBeTruthy();
  });
});
