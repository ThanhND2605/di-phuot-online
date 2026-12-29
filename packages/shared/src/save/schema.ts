import { z } from 'zod';
import { QuestLogSchema } from '../quest/log.ts';
import { CharacterLookSchema } from '../character/look.ts';
import { SeasonIdSchema } from '../season/season.ts';
import { SIM_CONSTANTS } from '../sim/types.ts';
import { TripJournalSchema } from './journal.ts';

export const SAVE_VERSION = 1;
export const SAVE_MAX_PENDING_EVENTS = 10;
export const SAVE_MAX_EVENT_SPOTS = 64;

// Keep identifiers compatible with route and content identifiers.
const slug = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Must be a lowercase slug');
const nonnegative = z.number().finite().nonnegative();
const count = z.number().int().nonnegative();
const uint32 = z.number().int().min(0).max(4_294_967_295);
const condition = z.number().finite().min(0).max(100);
const itemCount = z.number().int().min(1);

export const SimStateSchema = z
  .object({
    injury: z.enum(['none', 'injured', 'severe']).optional(),
    clockMin: nonnegative,
    startWeekday: z.number().int().min(0).max(6),
    fuelL: z.number().finite().min(0).max(SIM_CONSTANTS.tankL),
    stamina: condition,
    satiety: condition,
    hydration: condition,
    bike: z
      .object({ tyre: condition, brake: condition, chain: condition, oil: condition })
      .strict(),
    faults: z
      .array(z.enum(['flatTyre', 'brakeFade', 'brokenChain', 'overheat']))
      .refine((faults) => new Set(faults).size === faults.length, 'Fault IDs must be unique'),
    moneyVnd: count,
    rngSeed: uint32,
    odometerM: nonnegative,
  })
  .strict();

export const InventorySchema = z
  .object({
    raincoat: itemCount,
    'patch-kit': itemCount,
    'tool-kit': itemCount,
    'fuel-can': itemCount,
    water: itemCount,
    'dry-food': itemCount,
    'warm-jacket': itemCount,
    'first-aid': itemCount,
    'power-bank': itemCount,
    camera: itemCount,
  })
  .partial()
  .strict();

export const EventStateSchema = z
  .object({
    rngSeed: uint32,
    lastEventM: nonnegative,
    counts: z.record(slug, count),
    fogSeen: z.boolean(),
  })
  .strict();

export const TripStatsSchema = z
  .object({
    startClockMin: nonnegative,
    breakdowns: count,
    playS: nonnegative,
    finished: z.boolean(),
    finishKind: z.enum(['bus', 'loop']).optional(),
    // Missing in trips started before journals; no default, so parsing leaves those as they are.
    journal: TripJournalSchema.optional(),
  })
  .strict();

// tại sao: id toàn khoảng trắng bị từ chối giống luật của lượt chơi.
const claimId = z.string().refine((id) => id.trim() !== '', 'ID must not be blank');

export const RewardClaimSchema = z
  .object({ gameId: claimId, placeId: claimId, day: count })
  .strict();

const miniGameClaims = z.array(RewardClaimSchema).refine((claims) => {
  const keys = claims.map(({ gameId, placeId, day }) => JSON.stringify([gameId, placeId, day]));
  return new Set(keys).size === keys.length;
}, 'Reward claims must be unique');

// Kept here so protocol can reuse persistence types without a circular import.
export const TandemSaveSchema = z
  .object({
    status: z.enum(['riding', 'walking', 'waiting-support', 'support-ride', 'rented']),
    partnerId: z.uuid().optional(),
    role: z.enum(['driver', 'passenger']).optional(),
    epoch: count.optional(),
    support: z.object({ rentalId: slug, readyAtClockMin: nonnegative }).strict().optional(),
  })
  .strict()
  .refine((save) => {
    const fields = [save.partnerId, save.role, save.epoch];
    const present = fields.filter((value) => value !== undefined).length;
    return present === 0 || (present === 3 && save.status === 'riding');
  }, 'Partner, role and epoch must occur together only while riding')
  .refine(
    (save) =>
      save.support === undefined ||
      save.status === 'waiting-support' ||
      save.status === 'support-ride',
    'Support booking requires support status',
  );
export type TandemSave = z.infer<typeof TandemSaveSchema>;

export const SaveGameSchema = z
  .object({
    version: z.literal(SAVE_VERSION),
    savedAt: count,
    tripId: z.string().min(1).max(64),
    seed: z.number().refine(Number.isSafeInteger, 'Seed must be a safe integer'),
    difficultyId: z.enum(['relaxed', 'phuot', 'real']),
    bikeId: slug,
    realWeather: z.boolean(),
    // tại sao: save cũ thiếu mùa vẫn hợp lệ và không bị thêm giá trị mặc định khi parse.
    seasonId: SeasonIdSchema.optional(),
    character: CharacterLookSchema.optional(),
    tandem: TandemSaveSchema.optional(),
    quests: QuestLogSchema.optional(),
    miniGameClaims: miniGameClaims.optional(),
    sim: SimStateSchema,
    ride: z
      .object({
        distM: nonnegative,
        lateralM: z.number().finite(),
        segmentId: slug.optional(),
        dir: z.union([z.literal(1), z.literal(-1)]).optional(),
        odometerM: nonnegative.optional(),
        loopVisited: z.boolean().optional(),
      })
      .strict(),
    inventory: InventorySchema,
    eventState: EventStateSchema,
    pendingEventIds: z.array(slug).max(SAVE_MAX_PENDING_EVENTS),
    // Missing in saves from before roadside events; no default, so parsing leaves those as they are.
    usedEventSpotIds: z.array(slug).max(SAVE_MAX_EVENT_SPOTS).optional(),
    stats: TripStatsSchema,
  })
  .strict()
  // A restored clock must allow a nonnegative elapsed trip time.
  .refine((save) => save.sim.clockMin >= save.stats.startClockMin, {
    path: ['sim', 'clockMin'],
    message: 'Clock must not precede the trip start',
  });

export type SaveGame = z.infer<typeof SaveGameSchema>;

export function normalizeSaveRide(ride: SaveGame['ride'], defaultSegmentId: string) {
  // Apply legacy defaults only when restoring, so parsing preserves version 1 save shapes.
  return {
    segmentId: ride.segmentId ?? defaultSegmentId,
    distM: ride.distM,
    lateralM: ride.lateralM,
    dir: ride.dir ?? (1 as const),
    odometerM: ride.odometerM ?? ride.distM,
  };
}

export function parseSave(raw: string | null | undefined):
  | { ok: true; save: SaveGame }
  | {
      ok: false;
      reason: 'empty' | 'malformed' | 'version' | 'invalid';
    } {
  if (raw == null || raw.trim() === '') return { ok: false, reason: 'empty' };

  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { ok: false, reason: 'malformed' };
  }

  // Detect incompatible versions before checking the current version's shape.
  if (
    typeof data === 'object' &&
    data !== null &&
    'version' in data &&
    typeof data.version === 'number' &&
    data.version !== SAVE_VERSION
  ) {
    return { ok: false, reason: 'version' };
  }

  const result = SaveGameSchema.safeParse(data);
  return result.success ? { ok: true, save: result.data } : { ok: false, reason: 'invalid' };
}

export function serializeSave(save: SaveGame): string {
  SaveGameSchema.parse(save);
  return JSON.stringify(save);
}
