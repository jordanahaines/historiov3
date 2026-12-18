import { describe, expect, it } from "vitest";

import { formatSyncDateTime } from "@/lib/library/format-date";

describe("formatSyncDateTime", () => {
  it("formats afternoon times as mm/dd/yy hh:mmp", () => {
    expect(formatSyncDateTime("2026-11-09T14:02:00Z")).toBe("11/09/26 02:02p");
  });

  it("uses 12 for midnight and noon", () => {
    expect(formatSyncDateTime("2026-11-09T00:05:00Z")).toBe("11/09/26 12:05a");
    expect(formatSyncDateTime("2026-11-09T12:30:00Z")).toBe("11/09/26 12:30p");
  });

  it("returns a dash for an invalid date", () => {
    expect(formatSyncDateTime("nope")).toBe("–");
  });
});
