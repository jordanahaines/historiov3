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

const counts = { sources: 97, highlights: 1500 };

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
  await screen.findByText("Ready to import");
  // The button reads "Starting…" until the check-token transition settles.
  const importButton = (await screen.findByRole("button", {
    name: "Import highlights",
  })) as HTMLButtonElement;
  await waitFor(() => expect(importButton.disabled).toBe(false));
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
    expect(screen.queryByText("Ready to import")).toBeNull();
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

  it("step 2 shows the book counts and says only the most recent book highlights are imported", async () => {
    setup();
    await toStep2();
    expect(checkReadwiseTokenAction).toHaveBeenCalledWith("my-readwise-token");
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    expect(
      screen.getByText("1,500 highlights in 97 books on Readwise."),
    ).toBeTruthy();
    expect(screen.getByText(/100 most recent highlights/)).toBeTruthy();
    expect(screen.getByText(/Articles, tweets and podcasts/)).toBeTruthy();
    expect(screen.getByText(/use credits/)).toBeTruthy();
    expect(
      screen.getByText(/already in your library are skipped/),
    ).toBeTruthy();
    expect(screen.getByText("Step 2 of 2")).toBeTruthy();
  });

  it("imports with the token and daily sync on by default", async () => {
    const { onImportStarted, onClose } = setup();
    await toStep2();
    const daily = screen.getByRole("switch", { name: "Keep in sync daily" });
    expect((daily as HTMLInputElement).checked).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Import highlights" }));
    await waitFor(() => expect(onImportStarted).toHaveBeenCalledWith("ev-1"));
    expect(connectReadwiseAction).toHaveBeenCalledWith({
      token: "my-readwise-token",
      dailySync: true,
    });
    expect(onClose).toHaveBeenCalled();
  });

  it("can turn off daily sync before importing", async () => {
    setup();
    await toStep2();
    fireEvent.click(screen.getByRole("switch", { name: "Keep in sync daily" }));
    fireEvent.click(screen.getByRole("button", { name: "Import highlights" }));
    await waitFor(() => expect(connectReadwiseAction).toHaveBeenCalled());
    expect(connectReadwiseAction.mock.calls[0][0].dailySync).toBe(false);
  });

  it("shows an import error on step 2 and does not report success", async () => {
    connectReadwiseAction.mockResolvedValue({
      ok: false,
      error: "Couldn't start the import.",
    });
    const { onImportStarted } = setup();
    await toStep2();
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
