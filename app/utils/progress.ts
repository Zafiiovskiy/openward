/**
 * How far along a task looks when the server cannot say: quick at first, slowing as it nears
 * `ceiling`, never reaching it, so the bar always moves and only fills when the task is done.
 * After `halfLife` ms it is halfway to the ceiling.
 */
export function estimatedProgress(elapsedMs: number, halfLife = 1200, ceiling = 0.9): number {
  if (elapsedMs <= 0) return 0
  return ceiling * (1 - 0.5 ** (elapsedMs / halfLife))
}
