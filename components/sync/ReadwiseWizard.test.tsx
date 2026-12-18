// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const checkReadwiseTokenAction = vi.fn();
const connectReadwiseAction = vi.fn();
vi.mock("@/app/(app)/sync/readwise-actions", () => ({
  checkReadwiseTokenAction,
  connectReadwiseAction,
}));

const { ReadwiseWizard } = await import("@/components/sync/ReadwiseWizard");

const counts = {
  books: { sources: 97, highlights: 1500 },
  articles: { sources: 25, highlights: 300 },
  tweets: { sources: 1, highlights: 1 },
  podcasts: { sources: 0, highlights: 0 },
  supplementals: { sources: 6, highlights: 155 },
};

function setup() {
  const onClose = vi.fn();
  const onImportStarted = vi.fn();
  render(
    <ReadwiseWizard open onClose={onClose} onImportStarted={onImportStarted} />,
  );
  return { onClose, onImportStarted };
}

async function toStep2() {
  fireEvent.change(screen.getByLabelText("Access token"), {
    target: { value: "my-readwise-token" },
  });
  const check = screen.getByRole("button", {
    name: "Check token",
  }) as HTMLButtonElement;
  await waitFor(() => expect(check.disabled).toBe(false));
  fireEvent.click(check);
  await screen.findByText("What should we import?");
}

/** Back is disabled while the check-token transition is still settling; wait for it. */
async function clickBack() {
  const back = screen.getByRole("button", {
    name: "Back",
  }) as HTMLButtonElement;
  await waitFor(() => expect(back.disabled).toBe(false));
  fireEvent.click(back);
}

beforeEach(() => {
  vi.clearAllMocks();
  checkReadwiseTokenAction.mockResolvedValue({ ok: true, counts });
  connectReadwiseAction.mockResolvedValue({
    ok: true,
    ingestionEventId: "ev-1",
  });
});
afterEach(cleanup);

describe("ReadwiseWizard", () => {
  it("starts on the token step with a link to Readwise's token page and nothing saved", () => {
    setup();
    expect(screen.getByText("Connect Readwise")).toBeTruthy();
    const link = screen.getByRole("link", { name: /Get your token/ });
    expect(link.getAttribute("href")).toBe("https://readwise.io/access_token");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(
      (screen.getByRole("button", { name: "Check token" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(connectReadwiseAction).not.toHaveBeenCalled();
  });

  it("stays on step 1 with an inline error when the token is invalid", async () => {
    checkReadwiseTokenAction.mockResolvedValue({
      ok: false,
      error: "Readwise didn't accept that token. Check it and try again.",
    });
    setup();
    fireEvent.change(screen.getByLabelText("Access token"), {
      target: { value: "bad" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Check token" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(
      /didn't accept that token/,
    );
    expect(screen.getByText("Connect Readwise")).toBeTruthy();
    expect(screen.queryByText("What should we import?")).toBeNull();
  });

  it("shows a Readwise outage error on step 1 too", async () => {
    checkReadwiseTokenAction.mockResolvedValue({
      ok: false,
      error: "Couldn't reach Readwise. Try again in a minute.",
    });
    setup();
    fireEvent.change(screen.getByLabelText("Access token"), {
      target: { value: "tok-12345678" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Check token" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(
      /Couldn't reach Readwise/,
    );
    expect(screen.getByText("Connect Readwise")).toBeTruthy();
  });

  it("step 2 lists every kind ticked with its counts", async () => {
    setup();
    await toStep2();
    expect(checkReadwiseTokenAction).toHaveBeenCalledWith("my-readwise-token");
    const boxes = screen.getAllByRole("checkbox") as HTMLInputElement[];
    expect(boxes).toHaveLength(5);
    expect(boxes.every((box) => box.checked)).toBe(true);
    expect(screen.getByText("97 sources · 1,500 highlights")).toBeTruthy();
    expect(screen.getByText("Notes and other highlights")).toBeTruthy();
  });

  it("requires at least one kind to continue", async () => {
    setup();
    await toStep2();
    for (const box of screen.getAllByRole("checkbox")) fireEvent.click(box);
    expect(screen.getByRole("alert").textContent).toMatch(/at least one/);
    expect(
      (screen.getByRole("button", { name: "Continue" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    fireEvent.click(screen.getAllByRole("checkbox")[0]);
    expect(
      (screen.getByRole("button", { name: "Continue" }) as HTMLButtonElement)
        .disabled,
    ).toBe(false);
  });

  it("step 3 shows totals for the chosen kinds and imports with the chosen settings", async () => {
    const { onImportStarted, onClose } = setup();
    await toStep2();
    // Untick articles, podcasts and tweets: books + notes remain.
    const byName = (name: RegExp) =>
      screen.getByRole("checkbox", { name }) as HTMLInputElement;
    fireEvent.click(byName(/Articles/));
    fireEvent.click(byName(/Tweets/));
    fireEvent.click(byName(/Podcasts/));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    await screen.findByText("Ready to import");
    expect(
      screen.getByText("1,655 highlights from 103 sources will be considered."),
    ).toBeTruthy();
    expect(screen.getByText(/use credits/)).toBeTruthy();
    expect(
      screen.getByText(/already in your library are skipped/),
    ).toBeTruthy();
    const daily = screen.getByRole("switch", { name: "Keep in sync daily" });
    expect((daily as HTMLInputElement).checked).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Import highlights" }));
    await waitFor(() => expect(onImportStarted).toHaveBeenCalledWith("ev-1"));
    expect(connectReadwiseAction).toHaveBeenCalledWith({
      token: "my-readwise-token",
      kinds: ["books", "supplementals"],
      dailySync: true,
    });
    expect(onClose).toHaveBeenCalled();
  });

  it("can turn off daily sync before importing", async () => {
    setup();
    await toStep2();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByText("Ready to import");
    fireEvent.click(screen.getByRole("switch", { name: "Keep in sync daily" }));
    fireEvent.click(screen.getByRole("button", { name: "Import highlights" }));
    await waitFor(() => expect(connectReadwiseAction).toHaveBeenCalled());
    expect(connectReadwiseAction.mock.calls[0][0].dailySync).toBe(false);
  });

  it("shows an import error on step 3 and does not report success", async () => {
    connectReadwiseAction.mockResolvedValue({
      ok: false,
      error: "Couldn't start the import.",
    });
    const { onImportStarted } = setup();
    await toStep2();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByText("Ready to import");
    fireEvent.click(screen.getByRole("button", { name: "Import highlights" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(
      /Couldn't start/,
    );
    expect(onImportStarted).not.toHaveBeenCalled();
  });

  it("goes back a step keeping the token, and closing clears it and returns to step 1", async () => {
    const { onClose } = setup();
    await toStep2();
    await clickBack();
    expect(screen.getByText("Connect Readwise")).toBeTruthy();
    expect(
      (screen.getByLabelText("Access token") as HTMLInputElement).value,
    ).toBe("my-readwise-token");
    await toStep2();

    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalled();
    expect(screen.getByText("Connect Readwise")).toBeTruthy();
    expect(
      (screen.getByLabelText("Access token") as HTMLInputElement).value,
    ).toBe("");
  });
});
