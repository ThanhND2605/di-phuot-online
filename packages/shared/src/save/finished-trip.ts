import { z } from 'zod';
import { SaveGameSchema, SimStateSchema, TripStatsSchema, type SaveGame } from './schema.ts';

// Raise this when a trip gets a new field: an older tab drops trips with fields it does not know.
const FINISHED_TRIPS_VERSION = 1;
/** With a full journal in each, this many still leave the browser plenty of room for the save. */
export const FINISHED_TRIPS_MAX = 30;

// What the running save accepts must be accepted here too, or that trip would be lost.
const saved = SaveGameSchema.shape;

export const FinishedTripSchema = z
  .object({
    tripId: saved.tripId,
    finishedAt: saved.savedAt,
    group: z.boolean(),
    endedByCliff: z.boolean(),
    /** Went home by bus after losing the bike's driver; the ending alone looks like any bus trip. */
    stranded: z.boolean(),
    titles: z.array(z.string().min(1)),
    difficultyId: saved.difficultyId,
    bikeId: saved.bikeId,
    seasonId: saved.seasonId,
    character: saved.character,
    helpedQuestIds: z.array(z.string().min(1)),
    stats: TripStatsSchema.refine((stats) => stats.finished, 'The trip must be finished'),
    sim: SimStateSchema.pick({ clockMin: true, odometerM: true, moneyVnd: true }),
  })
  .strict()
  // The trip summary refuses to work with a clock before the start.
  .refine((trip) => trip.sim.clockMin >= trip.stats.startClockMin, {
    path: ['sim', 'clockMin'],
    message: 'Clock must not precede the trip start',
  });

export type FinishedTrip = z.infer<typeof FinishedTripSchema>;

/** What to remember of a trip that has ended, or null when it has not. Shares nothing with the save. */
export function finishedTripFrom(
  save: SaveGame,
  extra: {
    group: boolean;
    endedByCliff: boolean;
    stranded: boolean;
    titles: readonly string[];
  },
): FinishedTrip | null {
  // Parsing also copies every nested object and list.
  const result = FinishedTripSchema.safeParse({
    tripId: save.tripId,
    finishedAt: save.savedAt,
    group: extra.group,
    endedByCliff: extra.endedByCliff,
    stranded: extra.stranded,
    titles: extra.titles,
    difficultyId: save.difficultyId,
    bikeId: save.bikeId,
    ...(save.seasonId ? { seasonId: save.seasonId } : {}),
    ...(save.character ? { character: save.character } : {}),
    helpedQuestIds: save.quests?.doneIds ?? [],
    stats: save.stats,
    sim: {
      clockMin: save.sim.clockMin,
      odometerM: save.sim.odometerM,
      moneyVnd: save.sim.moneyVnd,
    },
  });
  return result.success ? result.data : null;
}

/**
 * Newest first. The first copy of a trip stays: the game can save again after the end, and a
 * second tab can still hold an older copy of the same trip.
 */
export function addFinishedTrip(
  trips: readonly FinishedTrip[],
  trip: FinishedTrip,
): FinishedTrip[] {
  if (trips.some((entry) => entry.tripId === trip.tripId)) return [...trips];
  return [trip, ...trips].slice(0, FINISHED_TRIPS_MAX);
}

/** A trip that cannot be read is left out, so it never takes the others with it. */
export function parseFinishedTrips(
  raw: string | null | undefined,
): { ok: true; trips: FinishedTrip[] } | { ok: false; reason: 'version' } {
  let data: unknown;
  try {
    data = JSON.parse(raw ?? '');
  } catch {
    return { ok: true, trips: [] };
  }
  if (typeof data !== 'object' || data === null) return { ok: true, trips: [] };
  // Not the same as empty: writing over it would destroy the trips of a newer game.
  if (
    'version' in data &&
    typeof data.version === 'number' &&
    data.version !== FINISHED_TRIPS_VERSION
  )
    return { ok: false, reason: 'version' };
  const list: unknown[] = 'trips' in data && Array.isArray(data.trips) ? data.trips : [];
  return {
    ok: true,
    trips: list.flatMap((entry) => {
      const result = FinishedTripSchema.safeParse(entry);
      return result.success ? [result.data] : [];
    }),
  };
}

export function serializeFinishedTrips(trips: readonly FinishedTrip[]): string {
  return JSON.stringify({
    version: FINISHED_TRIPS_VERSION,
    trips: FinishedTripSchema.array().parse(trips),
  });
}
