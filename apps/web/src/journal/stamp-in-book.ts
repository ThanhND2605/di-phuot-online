/** The ride writes a stamp before it saves the trip, so any later stamp is from another trip. */
export function stampInBook(visitedAt: number, finishedAt: number): boolean {
  return visitedAt <= finishedAt;
}
