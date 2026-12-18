/**
 * While `release()` hasn't been called, an interrupt (Ctrl-C, SIGTERM) runs
 * `onInterrupt` and then exits. The Readwise CLI uses it so that stopping a run
 * mid-import marks its sync event failed instead of leaving it "processing",
 * which would block every other Readwise sync for that user until the stale
 * window passed.
 */
export function failOnSignal(
  onInterrupt: (signal: NodeJS.Signals) => Promise<void>,
  exit: (code: number) => never = process.exit,
): { release: () => void } {
  const signals: NodeJS.Signals[] = ["SIGINT", "SIGTERM"];
  const handlers = signals.map((signal) => {
    const handler = () => {
      release();
      onInterrupt(signal)
        .catch((error) => console.error("Couldn't mark the sync failed", error))
        .finally(() => exit(130));
    };
    process.once(signal, handler);
    return [signal, handler] as const;
  });

  function release() {
    for (const [signal, handler] of handlers) process.off(signal, handler);
  }
  return { release };
}
