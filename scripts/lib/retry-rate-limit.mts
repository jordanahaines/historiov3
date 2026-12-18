import { RetryableError } from "workflow";

/**
 * Outside the workflow runtime nothing honours `RetryableError`, so a step
 * that asks to be retried later (Readwise's rate limit) is retried here after
 * its stated delay, up to `maxAttempts` times.
 */
export function withRateLimitRetry<Args extends unknown[], Result>(
  step: (...args: Args) => Promise<Result>,
  options: {
    maxAttempts?: number;
    sleep?: (ms: number) => Promise<void>;
    onWait?: (ms: number) => void;
  } = {},
): (...args: Args) => Promise<Result> {
  const {
    maxAttempts = 30,
    sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    onWait,
  } = options;

  return async (...args) => {
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await step(...args);
      } catch (error) {
        if (!(error instanceof RetryableError) || attempt >= maxAttempts) {
          throw error;
        }
        const wait = Math.max(0, error.retryAfter.getTime() - Date.now());
        onWait?.(wait);
        await sleep(wait);
      }
    }
  };
}
