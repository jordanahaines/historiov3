// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { RecentSyncs } from "@/components/sync/RecentSyncs";
import type { RecentSync } from "@/lib/authz/ingestion-events";

afterEach(cleanup);

function sync(over: Partial<RecentSync> = {}): RecentSync {
  return {
    id: "ev-1",
    at: "2026-11-09T14:02:00Z",
    source: "kindle_scribe",
    status: "completed",
    bookTitle: "The Silk Roads",
    highlightCount: 12,
    failedCount: 0,
    inProgressCount: 0,
    newInsightCount: 7,
    dedupedInsightCount: 0,
    ...over,
  };
}

function bodyRow() {
  return screen.getAllByRole("row")[1];
}

describe("RecentSyncs", () => {
  it("shows a failed badge only when highlights failed", () => {
    render(<RecentSyncs syncs={[sync({ failedCount: 3 })]} />);
    expect(within(bodyRow()).getByText("3 failed")).toBeTruthy();
    cleanup();
    render(<RecentSyncs syncs={[sync()]} />);
    expect(screen.queryByText(/failed/)).toBeNull();
  });

  it("shows N new, with the de-duplicated line only above zero", () => {
    render(<RecentSyncs syncs={[sync({ dedupedInsightCount: 4 })]} />);
    expect(screen.getByText("7 new")).toBeTruthy();
    expect(screen.getByText("4 de-duplicated")).toBeTruthy();
    cleanup();
    render(<RecentSyncs syncs={[sync()]} />);
    expect(screen.getByText("7 new")).toBeTruthy();
    // Only the definition note mentions the word; no per-row line.
    expect(screen.queryByText(/^\d+ de-duplicated$/)).toBeNull();
  });

  it("renders a failed import with dashes and no Retry link", () => {
    render(
      <RecentSyncs
        syncs={[
          sync({
            status: "failed",
            bookTitle: null,
            highlightCount: 0,
            newInsightCount: 0,
          }),
        ]}
      />,
    );
    const row = within(bodyRow());
    expect(row.getByText("Failed")).toBeTruthy();
    expect(row.getByText("0")).toBeTruthy();
    expect(row.getAllByText("—")).toHaveLength(3); // Book, Insights, Open
    expect(screen.queryByText("Retry")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("marks a run still being processed and its counts 'so far'", () => {
    render(<RecentSyncs syncs={[sync({ inProgressCount: 2 })]} />);
    const row = within(bodyRow());
    expect(row.getByText("Processing")).toBeTruthy();
    expect(row.getByText("12 so far")).toBeTruthy();
    expect(row.getByText("7 new so far")).toBeTruthy();
  });

  it("links to the Library scoped to the sync", () => {
    render(<RecentSyncs syncs={[sync()]} />);
    expect(
      screen.getByRole("link", { name: "Highlights ↗" }).getAttribute("href"),
    ).toBe("/library?lens=highlights&sync=ev-1");
    expect(
      screen.getByRole("link", { name: "Insights ↗" }).getAttribute("href"),
    ).toBe("/library?sync=ev-1");
  });

  it("defines de-duplicated in a note under the table", () => {
    render(<RecentSyncs syncs={[sync()]} />);
    expect(
      screen.getByText(/matched one already in your library/),
    ).toBeTruthy();
  });

  it("lists a Readwise sync with its icon and a dash for Book", () => {
    render(
      <RecentSyncs
        syncs={[
          sync({ source: "readwise", bookTitle: null, highlightCount: 40 }),
        ]}
      />,
    );
    const row = bodyRow();
    expect(within(row).getByText("Readwise")).toBeTruthy(); // the source's accessible name
    expect(row.querySelector('img[src*="readwise"]')).toBeTruthy();
    expect(within(row).getByText("—", { selector: "td" })).toBeTruthy();
    expect(within(row).getByText("40")).toBeTruthy();
  });

  it("shows an empty state pointing to the inbound address", () => {
    render(<RecentSyncs syncs={[]} />);
    expect(screen.getByText(/inbound address above/)).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
  });
});
