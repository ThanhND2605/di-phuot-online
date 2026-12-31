import { JOURNAL_JUMP_M, JOURNAL_MAX_LEGS, JOURNAL_STEP_M, type TripJournal } from './journal.ts';

// The odometer includes weaving, while the journal follows the road centreline.
const ODOMETER_TOLERANCE_RATIO = 0.02;
// Three full loops at the usual step; a damaged journal must not freeze the page that draws it.
const PROFILE_MAX_STEPS = 4000;

export interface RiddenPart {
  segmentId: string;
  fromM: number;
  toM: number;
}

export type JournalCoverage = 'none' | 'partial' | 'full';

export interface TripFalls {
  count: number;
  atLeast: boolean;
  worst?: TripJournal['worstFall'];
}

export interface RideProfilePoint {
  rideM: number;
  elevM: number;
}

export type ElevationAt = (segmentId: string, distM: number) => number | undefined;

export interface TripClocks {
  startClockMin: number;
  clockMin: number;
}

export function riddenParts(journal: TripJournal | undefined): RiddenPart[] {
  const parts: RiddenPart[] = [];
  for (const leg of journal?.legs ?? []) {
    if (leg.fromM === leg.toM) continue;
    const part = {
      segmentId: leg.segmentId,
      fromM: Math.min(leg.fromM, leg.toM),
      toM: Math.max(leg.fromM, leg.toM),
    };
    let firstVisit = parts.length;
    for (let index = 0; index < parts.length;) {
      const previous = parts[index]!;
      if (
        previous.segmentId === part.segmentId &&
        previous.fromM <= part.toM &&
        part.fromM <= previous.toM
      ) {
        part.fromM = Math.min(part.fromM, previous.fromM);
        part.toM = Math.max(part.toM, previous.toM);
        firstVisit = Math.min(firstVisit, index);
        parts.splice(index, 1);
      } else {
        index++;
      }
    }
    parts.splice(firstVisit, 0, part);
  }
  return parts;
}

export function journalCoverage(
  journal: TripJournal | undefined,
  odometerM: number,
): JournalCoverage {
  if (!journal || journal.legs.length === 0) return 'none';
  if (journal.legs.length >= JOURNAL_MAX_LEGS) return 'partial';
  let recordedM = 0;
  for (const leg of journal.legs) recordedM += Math.abs(leg.toM - leg.fromM);
  const allowanceM = journal.legs.length * JOURNAL_STEP_M + odometerM * ODOMETER_TOLERANCE_RATIO;
  return recordedM + allowanceM >= odometerM ? 'full' : 'partial';
}

export function tripFalls(
  journal: TripJournal | undefined,
  odometerM: number,
): TripFalls | undefined {
  const full = journalCoverage(journal, odometerM) === 'full';
  if (!journal || (journal.falls === 0 && !full)) return undefined;
  return {
    count: journal.falls,
    atLeast: !full,
    ...(journal.worstFall ? { worst: { ...journal.worstFall } } : {}),
  };
}

export function rideProfile(
  journal: TripJournal | undefined,
  elevationAt: ElevationAt,
  stepM: number,
): RideProfilePoint[][] {
  if (!(stepM > 0)) throw new RangeError('stepM must be positive');
  const pieces: RideProfilePoint[][] = [];
  let piece: RideProfilePoint[] = [];
  let rideM = 0;
  let previousLeg: TripJournal['legs'][number] | undefined;
  const recordedM = (journal?.legs ?? []).reduce(
    (sum, leg) => sum + Math.abs(leg.toM - leg.fromM),
    0,
  );
  const strideM = Math.max(stepM, recordedM / PROFILE_MAX_STEPS);

  function finishPiece(): void {
    if (piece.length >= 2) pieces.push(piece);
    piece = [];
  }

  function sample(segmentId: string, distM: number, sampleRideM: number): void {
    const elevM = elevationAt(segmentId, distM);
    if (elevM === undefined) {
      finishPiece();
      return;
    }
    const previous = piece.at(-1);
    if (previous?.rideM === sampleRideM && previous.elevM === elevM) return;
    piece.push({ rideM: sampleRideM, elevM });
  }

  for (const leg of journal?.legs ?? []) {
    const lengthM = Math.abs(leg.toM - leg.fromM);
    if (lengthM === 0) continue;
    if (
      previousLeg &&
      previousLeg.segmentId === leg.segmentId &&
      Math.abs(leg.fromM - previousLeg.toM) > JOURNAL_JUMP_M
    ) {
      finishPiece();
    }
    const direction = Math.sign(leg.toM - leg.fromM);
    for (let offsetM = 0; offsetM < lengthM; offsetM += strideM) {
      sample(leg.segmentId, leg.fromM + direction * offsetM, rideM + offsetM);
    }
    rideM += lengthM;
    sample(leg.segmentId, leg.toM, rideM);
    previousLeg = leg;
  }
  finishPiece();
  return pieces;
}

export function tripDays(clock: TripClocks): number {
  const minutesPerDay = 24 * 60;
  return (
    Math.floor(clock.clockMin / minutesPerDay) - Math.floor(clock.startClockMin / minutesPerDay) + 1
  );
}
