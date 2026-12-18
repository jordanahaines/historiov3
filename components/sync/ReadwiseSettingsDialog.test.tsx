// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const updateReadwiseSettingsAction = vi.fn();
const replaceReadwiseTokenAction = vi.fn();
const refresh = vi.fn();
const router = { refresh };
vi.mock("@/app/(app)/sync/readwise-actions", () => ({
  updateReadwiseSettingsAction,
  replaceReadwiseTokenAction,
}));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const { ReadwiseSettingsDialog } =
  await import("@/components/sync/ReadwiseSettingsDialog");

beforeEach(() => {
  vi.clearAllMocks();
  updateReadwiseSettingsAction.mockResolvedValue({ ok: true });
  replaceReadwiseTokenAction.mockResolvedValue({ ok: true });
});
afterEach(cleanup);

function setup(dailySync = true) {
  const onClose = vi.fn();
  render(
    <ReadwiseSettingsDialog open onClose={onClose} dailySync={dailySync} />,
  );
  return { onClose };
}

describe("ReadwiseSettingsDialog", () => {
  it("starts from the saved daily-sync setting and says only recent books are imported", () => {
    setup(false);
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    expect(screen.getByText(/Books only/)).toBeTruthy();
    expect(screen.getByText(/100 most recent/)).toBeTruthy();
    expect((screen.getByRole("switch") as HTMLInputElement).checked).toBe(
      false,
    );
  });

  it("saves daily sync, then closes and refreshes", async () => {
    const { onClose } = setup(false);
    fireEvent.click(screen.getByRole("switch"));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(updateReadwiseSettingsAction).toHaveBeenCalledWith({
      dailySync: true,
    });
    expect(refresh).toHaveBeenCalled();
  });

  it("replaces the token and never keeps it in the field afterwards", async () => {
    setup();
    const field = screen.getByLabelText("New access token") as HTMLInputElement;
    expect(
      (
        screen.getByRole("button", {
          name: "Replace token",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    fireEvent.change(field, { target: { value: "new-token-123" } });
    fireEvent.click(screen.getByRole("button", { name: "Replace token" }));
    expect(await screen.findByText("Token replaced.")).toBeTruthy();
    expect(replaceReadwiseTokenAction).toHaveBeenCalledWith("new-token-123");
    expect(field.value).toBe("");
  });

  it("shows an error for a token Readwise rejects", async () => {
    replaceReadwiseTokenAction.mockResolvedValue({
      ok: false,
      error: "Readwise didn't accept that token. Check it and try again.",
    });
    setup();
    fireEvent.change(screen.getByLabelText("New access token"), {
      target: { value: "bad-token-123" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Replace token" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(
      /didn't accept/,
    );
    expect(screen.queryByText("Token replaced.")).toBeNull();
  });
});
