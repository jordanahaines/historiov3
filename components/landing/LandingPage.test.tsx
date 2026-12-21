// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { LandingPage } from "./LandingPage";

afterEach(cleanup);

function setup({ stars = 0 }: { stars?: number | null } = {}) {
  render(<LandingPage stars={stars} />);
}

describe("LandingPage", () => {
  it("shows the masthead, the four steps and the side-project section", () => {
    setup();
    expect(
      screen.getByRole("heading", {
        level: 1,
        name: /Connections hide between your favorite histories/,
      }),
    ).toBeTruthy();
    for (const lead of ["Connect", "Wander", "Share"]) {
      expect(screen.getByText(lead)).toBeTruthy();
    }
    for (const step of [
      "Start with the history you're familiar with",
      "Build a library of insights",
      "Place it in time and space",
      "Discover new connections",
    ]) {
      expect(
        screen.getByRole("heading", { level: 3, name: new RegExp(step) }),
      ).toBeTruthy();
    }
    expect(
      screen.getByRole("heading", { name: /Hi, I'm Jordan/ }),
    ).toBeTruthy();
  });

  it("sends every Check it Out and the demo library button to /library", () => {
    setup();
    const checkItOut = screen.getAllByRole("link", { name: "Check it Out" });
    expect(checkItOut).toHaveLength(3);
    for (const link of checkItOut)
      expect(link.getAttribute("href")).toBe("/library");
    expect(
      screen
        .getByRole("link", { name: "View Demo Library" })
        .getAttribute("href"),
    ).toBe("/library");
  });

  it("opens the demo map in split view", () => {
    setup();
    expect(
      screen
        .getByRole("link", { name: "View Demo Timeline & Map" })
        .getAttribute("href"),
    ).toBe("/map?view=split");
  });

  it("shows the For You demo as disabled and coming soon", () => {
    setup();
    const forYou = screen.getByRole("button", {
      name: /Open Demo For You Page/,
    });
    expect((forYou as HTMLButtonElement).disabled).toBe(true);
    expect(within(forYou).getByText("Coming soon")).toBeTruthy();
  });

  it("gives every step illustration alt text", () => {
    setup();
    const images = screen.getAllByRole("img");
    expect(images.length).toBeGreaterThanOrEqual(5);
    for (const image of images) expect(image.getAttribute("alt")).toBeTruthy();
  });

  it("links the two Building Historio posts on Substack", () => {
    setup();
    const posts = screen.getByRole("complementary", {
      name: "BUILDING HISTORIO",
    });
    const links = within(posts).getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "https://learnbuildteach.substack.com/p/building-historio-episode-1-which",
      "https://learnbuildteach.substack.com/p/building-historio-episode-0",
    ]);
  });

  it("shows Jordan's photo in the Subscribe modal", async () => {
    setup();
    fireEvent.click(
      screen.getAllByRole("button", { name: "Subscribe for Updates" })[0],
    );
    const dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).getByRole("img", { name: "Jordan Haines" }),
    ).toBeTruthy();
  });

  it("shows the GitHub star count only once there are stars", () => {
    setup({ stars: 0 });
    expect(
      screen.getByRole("link", { name: "Star Historio on GitHub" }),
    ).toBeTruthy();
    cleanup();

    setup({ stars: 12 });
    expect(
      screen.getByRole("link", { name: "Star Historio on GitHub (12 stars)" }),
    ).toBeTruthy();
  });
});

describe("Subscribe for Updates", () => {
  it("opens the Substack widget from every subscribe control and closes with the close button", async () => {
    setup();
    const triggers = screen.getAllByRole("button", {
      name: "Subscribe for Updates",
    });
    // Header, masthead, and the side-project section.
    expect(triggers).toHaveLength(3);

    for (const trigger of triggers) {
      fireEvent.click(trigger);
      const dialog = await screen.findByRole("dialog");
      const frame = within(dialog).getByTitle(
        "Subscribe to Learn Build Teach on Substack",
      );
      expect(frame.getAttribute("src")).toBe(
        "https://learnbuildteach.substack.com/embed",
      );
      fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    }
  });

  it("closes with Escape", async () => {
    setup();
    fireEvent.click(
      screen.getAllByRole("button", { name: "Subscribe for Updates" })[0],
    );
    const dialog = await screen.findByRole("dialog");
    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});
