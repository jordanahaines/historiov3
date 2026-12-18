import { describe, expect, it, vi } from "vitest";
import { RetryableError } from "workflow";

import { withRateLimitRetry } from "./retry-rate-limit.mjs";

describe("withRateLimitRetry", () => {
  it("waits the stated delay and retries a retryable error", async () => {
    const step = vi
      .fn()
      .mockRejectedValueOnce(
        new RetryableError("slow down", { retryAfter: 5000 }),
      )
      .mockResolvedValue("ok");
    const sleep = vi.fn().mockResolvedValue(undefined);

    const result = await withRateLimitRetry(step, { sleep })("arg");

    expect(result).toBe("ok");
    expect(step).toHaveBeenCalledTimes(2);
    expect(step).toHaveBeenCalledWith("arg");
    expect(sleep).toHaveBeenCalledTimes(1);
    expect(sleep.mock.calls[0][0]).toBeGreaterThan(3000);
  });

  it("does not retry other errors", async () => {
    const step = vi.fn().mockRejectedValue(new Error("boom"));
    await expect(
      withRateLimitRetry(step, { sleep: vi.fn() })(),
    ).rejects.toThrow("boom");
    expect(step).toHaveBeenCalledTimes(1);
  });

  it("gives up after maxAttempts", async () => {
    const step = vi
      .fn()
      .mockRejectedValue(new RetryableError("slow", { retryAfter: 1 }));
    await expect(
      withRateLimitRetry(step, { maxAttempts: 3, sleep: vi.fn() })(),
    ).rejects.toBeInstanceOf(RetryableError);
    expect(step).toHaveBeenCalledTimes(3);
  });
});
