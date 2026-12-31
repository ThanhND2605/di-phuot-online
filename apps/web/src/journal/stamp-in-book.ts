/** The last stamp and the end of the trip are written moments apart. */
export const LAST_STEP_MS = 5000;

/** Right after a trip every stamp belongs in its book; a reopened book leaves out later trips. */
export function stampInBook(visitedAt: number, finishedAt: number, reopened: boolean): boolean {
  return !reopened || visitedAt <= finishedAt + LAST_STEP_MS;
}
