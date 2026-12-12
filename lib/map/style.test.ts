import { describe, expect, it } from "vitest";

import { mapStyleUrl } from "@/lib/map/style";

describe("mapStyleUrl", () => {
  it("sends no key when none is set, leaving Stadia to check the domain", () => {
    expect(mapStyleUrl(undefined)).not.toContain("api_key");
    expect(mapStyleUrl("")).not.toContain("api_key");
  });

  it("adds the key when one is set", () => {
    expect(mapStyleUrl("abc")).toMatch(/alidade_smooth\.json\?api_key=abc$/);
  });
});
