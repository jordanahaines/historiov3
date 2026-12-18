import { describe, expect, it, vi } from "vitest";

import { failOnSignal } from "./fail-on-signal.mjs";

const flush = () => new Promise((r) => setTimeout(r, 0));

describe("failOnSignal", () => {
  it("runs the handler once and exits 130 on an interrupt", async () => {
    const onInterrupt = vi.fn().mockResolvedValue(undefined);
    const exit = vi.fn() as unknown as (code: number) => never;
    const guard = failOnSignal(onInterrupt, exit);

    process.emit("SIGINT");
    process.emit("SIGINT");
    await flush();

    expect(onInterrupt).toHaveBeenCalledTimes(1);
    expect(onInterrupt).toHaveBeenCalledWith("SIGINT");
    expect(exit).toHaveBeenCalledWith(130);
    guard.release();
  });

  it("still exits when marking the sync failed throws", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const exit = vi.fn() as unknown as (code: number) => never;
    const guard = failOnSignal(async () => {
      throw new Error("db down");
    }, exit);
    process.emit("SIGTERM");
    await flush();
    expect(exit).toHaveBeenCalledWith(130);
    guard.release();
  });

  it("does nothing once released", async () => {
    const onInterrupt = vi.fn().mockResolvedValue(undefined);
    const guard = failOnSignal(onInterrupt, vi.fn() as never);
    const before = process.listenerCount("SIGINT");
    guard.release();
    expect(process.listenerCount("SIGINT")).toBe(before - 1);
    expect(onInterrupt).not.toHaveBeenCalled();
  });
});
