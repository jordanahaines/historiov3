import { beforeEach, describe, expect, it, vi } from "vitest";

const listDailyReadwiseUserIds = vi.fn();
const startReadwiseSync = vi.fn();
vi.mock("@/lib/authz/import-connections", () => ({ listDailyReadwiseUserIds }));
vi.mock("@/lib/sync/start-readwise-sync", () => ({ startReadwiseSync }));

const { GET } = await import("./route");

const call = (auth?: string) =>
  GET(
    new Request("https://x.test/api/cron/readwise-sync", {
      headers: auth ? { authorization: auth } : {},
    }),
  );

beforeEach(() => {
  vi.clearAllMocks();
  process.env.CRON_SECRET = "s3cret-value";
  listDailyReadwiseUserIds.mockResolvedValue(["u1", "u2", "u3"]);
});

describe("GET /api/cron/readwise-sync", () => {
  it("rejects a request without the bearer secret and starts nothing", async () => {
    expect((await call()).status).toBe(401);
    expect((await call("Bearer wrong")).status).toBe(401);
    expect(startReadwiseSync).not.toHaveBeenCalled();
  });

  it("refuses to run when CRON_SECRET is not configured", async () => {
    delete process.env.CRON_SECRET;
    expect((await call("Bearer undefined")).status).toBe(500);
    expect(startReadwiseSync).not.toHaveBeenCalled();
  });

  it("starts a sync per daily user and keeps going when one fails or is already running", async () => {
    startReadwiseSync
      .mockResolvedValueOnce({ started: true, ingestionEventId: "e1" })
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValueOnce({ started: false, reason: "already_running" });
    const response = await call("Bearer s3cret-value");
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      users: 3,
      started: 1,
      failed: 1,
      skipped: 1,
    });
  });
});
