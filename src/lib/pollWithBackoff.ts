/**
 * pollWithBackoff — the shared "wait for an async server job to land" loop (GEO-POLL-1).
 * Pure and React-free: callers own the state, this owns only the waiting.
 */
const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))

// Waits each delay, runs `step`, and resolves true on the first landed step; false when the delays run out or the owner died.
export async function pollWithBackoff(
  delaysMs: readonly number[],
  step: () => Promise<boolean>,
  isAlive: () => boolean,
): Promise<boolean> {
  for (const delayMs of delaysMs) {
    await sleep(delayMs)
    if (!isAlive()) return false
    const landed = await step()
    if (!isAlive()) return false
    if (landed) return true
  }
  return false
}
