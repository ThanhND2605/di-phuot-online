import { z } from 'zod';
import { SaveGameSchema, SimStateSchema, TripStatsSchema, type SaveGame } from './schema.ts';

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
  extra: { group: boolean; endedByCliff: boolean; titles: readonly string[] },
): FinishedTrip | null {
  // Parsing also copies every nested object and list.
  const result = FinishedTripSchema.safeParse({
    tripId: save.tripId,
    finishedAt: save.savedAt,
    group: extra.group,
    endedByCliff: extra.endedByCliff,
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

/** Newest first. The game saves more than once at the end, so the same trip replaces itself. */
export function addFinishedTrip(
  trips: readonly FinishedTrip[],
  trip: FinishedTrip,
): FinishedTrip[] {
  const known = trips.some((entry) => entry.tripId === trip.tripId);
  const next = known
    ? trips.map((entry) =>
        entry.tripId === trip.tripId ? { ...trip, finishedAt: entry.finishedAt } : entry,
      )
    : [trip, ...trips];
  return next.slice(0, FINISHED_TRIPS_MAX);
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
