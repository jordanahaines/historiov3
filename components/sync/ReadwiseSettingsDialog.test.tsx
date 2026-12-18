// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getReadwiseCountsAction = vi.fn();
const updateReadwiseSettingsAction = vi.fn();
const replaceReadwiseTokenAction = vi.fn();
const refresh = vi.fn();
const router = { refresh };
vi.mock("@/app/(app)/sync/readwise-actions", () => ({
  getReadwiseCountsAction,
  updateReadwiseSettingsAction,
  replaceReadwiseTokenAction,
}));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const { ReadwiseSettingsDialog } =
  await import("@/components/sync/ReadwiseSettingsDialog");

const counts = {
  books: { sources: 97, highlights: 1500 },
  articles: { sources: 25, highlights: 300 },
  tweets: { sources: 1, highlights: 1 },
  podcasts: { sources: 0, highlights: 0 },
  supplementals: { sources: 6, highlights: 155 },
};

beforeEach(() => {
  vi.clearAllMocks();
  getReadwiseCountsAction.mockResolvedValue({ ok: true, counts });
  updateReadwiseSettingsAction.mockResolvedValue({ ok: true });
  replaceReadwiseTokenAction.mockResolvedValue({ ok: true });
});
afterEach(cleanup);

function setup(kinds = ["books"], dailySync = true) {
  const onClose = vi.fn();
  render(
    <ReadwiseSettingsDialog
      open
      onClose={onClose}
      kinds={kinds}
      dailySync={dailySync}
    />,
  );
  return { onClose };
}

describe("ReadwiseSettingsDialog", () => {
  it("loads counts with the stored token and starts from the saved settings", async () => {
    setup(["books"], false);
    expect(
      await screen.findByText("97 sources · 1,500 highlights"),
    ).toBeTruthy();
    const boxes = screen.getAllByRole("checkbox") as HTMLInputElement[];
    expect(boxes.map((b) => b.checked)).toEqual([
      true,
      false,
      false,
      false,
      false,
    ]);
    expect((screen.getByRole("switch") as HTMLInputElement).checked).toBe(
      false,
    );
  });

  it("saves the changed kinds and daily sync, then closes and refreshes", async () => {
    const { onClose } = setup(["books"], false);
    await screen.findByText("97 sources · 1,500 highlights");
    fireEvent.click(screen.getByRole("checkbox", { name: /Articles/ }));
    fireEvent.click(screen.getByRole("switch"));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(updateReadwiseSettingsAction).toHaveBeenCalledWith({
      kinds: ["books", "articles"],
      dailySync: true,
    });
    expect(refresh).toHaveBeenCalled();
  });

  it("will not save with no kind selected", async () => {
    setup(["books"]);
    await screen.findByText("97 sources · 1,500 highlights");
    fireEvent.click(screen.getByRole("checkbox", { name: /Books/ }));
    expect(screen.getByRole("alert").textContent).toMatch(/at least one/);
    expect(
      (screen.getByRole("button", { name: "Save" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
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
