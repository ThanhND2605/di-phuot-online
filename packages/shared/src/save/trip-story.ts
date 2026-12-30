import type { TripJournal } from './journal.ts';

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

export const riddenParts: (journal: TripJournal | undefined) => RiddenPart[] = () => {
  throw new Error('not implemented');
};

export const journalCoverage: (
  journal: TripJournal | undefined,
  odometerM: number,
) => JournalCoverage = () => {
  throw new Error('not implemented');
};

export const tripFalls: (
  journal: TripJournal | undefined,
  odometerM: number,
) => TripFalls | undefined = () => {
  throw new Error('not implemented');
};

export const rideProfile: (
  journal: TripJournal | undefined,
  elevationAt: ElevationAt,
  stepM: number,
) => RideProfilePoint[][] = () => {
  throw new Error('not implemented');
};

export const tripDays: (clock: TripClocks) => number = () => {
  throw new Error('not implemented');
};
