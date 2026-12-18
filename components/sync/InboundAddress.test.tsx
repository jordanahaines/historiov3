// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { InboundAddress } from "@/components/sync/InboundAddress";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("InboundAddress", () => {
  it("copies the address and confirms with Copied", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    render(<InboundAddress address="abc@in.test" regenerate={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Copy address" }));
    await waitFor(() => expect(screen.getByText("Copied")).toBeTruthy());
    expect(writeText).toHaveBeenCalledWith("abc@in.test");
  });

  it("asks before regenerating, then shows the new address", async () => {
    const regenerate = vi
      .fn()
      .mockResolvedValue({ ok: true, address: "new@in.test" });
    render(<InboundAddress address="old@in.test" regenerate={regenerate} />);
    fireEvent.click(screen.getByRole("button", { name: "Regenerate address" }));
    expect(regenerate).not.toHaveBeenCalled();
    expect(
      screen.getByText(/old address stops working immediately/),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Yes, regenerate" }));
    await waitFor(() =>
      expect(screen.getByTestId("inbound-address").textContent).toBe(
        "new@in.test",
      ),
    );
  });

  it("cancel leaves the address alone", () => {
    const regenerate = vi.fn();
    render(<InboundAddress address="old@in.test" regenerate={regenerate} />);
    fireEvent.click(screen.getByRole("button", { name: "Regenerate address" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(regenerate).not.toHaveBeenCalled();
    expect(screen.getByTestId("inbound-address").textContent).toBe(
      "old@in.test",
    );
  });
});
