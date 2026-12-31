import { describe, expect, it } from 'vitest';
import { rideProfile, type TripJournal } from '@phuot/shared';

// The most legs a journal keeps.
const MAX_LEGS = 300;

const journal = (legs: TripJournal['legs']): TripJournal => ({ legs, falls: 0 });
/** Counts the look-ups and gives up early, so an unbounded loop fails instead of hanging. */
const counted = (limit: number) => {
  let calls = 0;
  const elevationAt = (_segmentId: string, distM: number) => {
    calls += 1;
    if (calls > limit) throw new Error('too many samples');
    return distM / 100;
  };
  return { elevationAt, calls: () => calls };
};

describe('rideProfile: a damaged or endless journal stays affordable', () => {
  it('spreads a bounded number of samples over a leg of a billion kilometres', () => {
    const { elevationAt } = counted(10_000);
    const pieces = rideProfile(
      journal([{ segmentId: 'main', fromM: 0, toM: 1e12 }]),
      elevationAt,
      250,
    );
    expect(pieces).toHaveLength(1);
    expect(pieces[0]![0]).toEqual({ rideM: 0, elevM: 0 });
    expect(pieces[0]!.at(-1)).toEqual({ rideM: 1e12, elevM: 1e10 });
    expect(pieces[0]!.length).toBeGreaterThan(1000);
  });

  it('keeps every leg of a full journal that rides the whole road back and forth', () => {
    const { elevationAt } = counted(10_000);
    const legs = Array.from({ length: MAX_LEGS }, (_, index) =>
      index % 2
        ? { segmentId: 'main', fromM: 165_550, toM: 50 }
        : { segmentId: 'main', fromM: 50, toM: 165_550 },
    );
    const points = rideProfile(journal(legs), elevationAt, 250).flat();
    expect(points.at(-1)!.rideM).toBe(MAX_LEGS * 165_500);
    expect(points.filter((point) => point.elevM === 1655.5)).toHaveLength(MAX_LEGS / 2);
  });

  it('does not thin out the longest real ride, the full loop', () => {
    const { elevationAt } = counted(10_000);
    const [piece] = rideProfile(
      journal([{ segmentId: 'main', fromM: 0, toM: 303_500 }]),
      elevationAt,
      250,
    );
    expect(piece).toHaveLength(303_500 / 250 + 1);
  });
});
