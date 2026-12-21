import { z } from 'zod';
import { networkDistanceM, nextAttachmentAhead } from '../network/position.ts';
import type { Dir, JunctionExit, NetPos } from '../network/position.ts';
import type { RoadNetwork } from '../network/schema.ts';
import { rentalCondition } from '../prep/logic.ts';
import { SPEED_SCALE } from '../ride/motorbike.ts';
import { nextRandom } from '../sim/bike.ts';
import { applyBody } from '../sim/body.ts';
import { advanceClock, spend } from '../sim/resources.ts';
import { SIM_CONSTANTS } from '../sim/types.ts';
import type { DifficultyParams, SimEvent, SimInput, SimResult, SimState } from '../sim/types.ts';
import { requireRange } from '../sim/validate.ts';

export const STRANDED_CONSTANTS = {
  walkSpeedMps: 1.25,
  walkStaminaMul: 2,
  supportWaitMinMin: 10,
  supportWaitMaxMin: 20,
  supportVndPerKm: 8000,
  supportMinFareVnd: 30000,
  rentalArriveRadiusM: 80,
} as const;

const slug = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Must be a lowercase slug');
export const RentalPointSchema = z
  .object({
    id: slug,
    stopId: slug,
    segmentId: slug,
    distM: z.number().finite().nonnegative(),
  })
  .strict();
export type RentalPoint = z.infer<typeof RentalPointSchema>;

const RentalPointsSchema = z.array(RentalPointSchema).superRefine((points, ctx) => {
  const ids = new Set<string>();
  for (const [i, point] of points.entries()) {
    if (ids.has(point.id)) {
      ctx.addIssue({ code: 'custom', path: [i, 'id'], message: 'Rental IDs must be unique' });
    }
    ids.add(point.id);
  }
});

export function parseRentalPoints(data: unknown): RentalPoint[] {
  const result = RentalPointsSchema.safeParse(data);
  if (!result.success) throw new Error(`Invalid rental points: ${result.error.message}`);
  return result.data;
}

export function walkAdvanceM(realDtS: number, stamina: number): number {
  requireRange('realDtS', realDtS);
  requireRange('stamina', stamina, 0, 100);
  const distanceM = stamina === 0 ? 0 : STRANDED_CONSTANTS.walkSpeedMps * SPEED_SCALE * realDtS;
  requireRange('distanceM', distanceM);
  return distanceM;
}

export function stepWalker(
  state: SimState,
  input: SimInput,
  difficulty: DifficultyParams,
): { state: SimState; events: SimEvent[] } {
  requireRange('odometerM', state.odometerM);
  const clockMin = advanceClock(state.clockMin, input.realDtS);
  // tại sao: applyBody chỉ nhân staminaMul khi hao thể lực, giữ nguyên hồi phục và trần chấn thương.
  const body = applyBody(state, input, {
    ...difficulty,
    staminaMul: difficulty.staminaMul * STRANDED_CONSTANTS.walkStaminaMul,
  });
  const odometerM = state.odometerM + input.distanceM;
  requireRange('odometerM', odometerM);
  requireRange('clockMin', clockMin);
  return {
    state: { ...body.state, clockMin, odometerM },
    events: body.exhausted ? [{ type: 'exhausted' }] : [],
  };
}

export function supportWaitMin(seed: number): { waitMin: number; seed: number } {
  const draw = nextRandom(seed);
  const { supportWaitMinMin: min, supportWaitMaxMin: max } = STRANDED_CONSTANTS;
  return { waitMin: min + Math.floor(draw.value * (max - min + 1)), seed: draw.seed };
}

export function supportFareVnd(distanceM: number): number {
  requireRange('distanceM', distanceM);
  const fare = Math.max(
    STRANDED_CONSTANTS.supportMinFareVnd,
    Math.ceil(((distanceM / 1000) * STRANDED_CONSTANTS.supportVndPerKm) / 1000) * 1000,
  );
  requireRange('fareVnd', fare, 0, Number.MAX_SAFE_INTEGER);
  return fare;
}

function validatePos(pos: NetPos): void {
  requireRange('distM', pos.distM);
  if (pos.dir !== 1 && pos.dir !== -1) throw new RangeError('dir must be 1 or -1');
}

function segmentAt(network: RoadNetwork, pos: NetPos) {
  validatePos(pos);
  const segment = network.segments.find((entry) => entry.id === pos.segmentId);
  if (!segment) throw new RangeError(`Unknown segment: ${pos.segmentId}`);
  requireRange('distM', pos.distM, 0, segment.lengthM);
  return segment;
}

function rentalPos(rental: RentalPoint): NetPos {
  return { segmentId: rental.segmentId, distM: rental.distM, dir: 1 };
}

export function nearestRentalByRoad(
  network: RoadNetwork,
  pos: NetPos,
  rentals: readonly RentalPoint[],
): { rental: RentalPoint; distanceM: number } | null {
  segmentAt(network, pos);
  let nearest: { rental: RentalPoint; distanceM: number } | null = null;
  // tại sao: chỉ một lần tìm đường mỗi điểm; bốn điểm chưa cần cache hay vòng lặp cặp điểm.
  for (const rental of rentals) {
    const target = rentalPos(rental);
    segmentAt(network, target);
    const distanceM = networkDistanceM(network, pos, target);
    if (Number.isFinite(distanceM) && (nearest === null || distanceM < nearest.distanceM)) {
      nearest = { rental, distanceM };
    }
  }
  return nearest;
}

export function directedDistanceM(network: RoadNetwork, pos: NetPos, target: NetPos): number {
  const segment = segmentAt(network, pos);
  segmentAt(network, target);
  const directM = (target.distM - pos.distM) * pos.dir;
  const direct = pos.segmentId === target.segmentId && directM >= 0 ? directM : Infinity;
  if (direct === 0) return 0;
  // tại sao: bỏ attachment hiện tại, đi tới nút nằm hẳn phía trước hoặc đầu đoạn rồi mới quay.
  // Dùng lại chỉ mục mạng; mỗi hướng chỉ cần một lần tìm đường từ nút đó tới đích.
  const next = nextAttachmentAhead(network, pos);
  const nodeM = next?.distM ?? (pos.dir === 1 ? segment.lengthM : 0);
  const toNodeM = Math.abs(nodeM - pos.distM);
  if (direct <= toNodeM) return direct;
  return Math.min(direct, toNodeM + networkDistanceM(network, { ...pos, distM: nodeM }, target));
}

export function exitToward(
  network: RoadNetwork,
  exits: readonly JunctionExit[],
  target: NetPos,
): JunctionExit | undefined {
  segmentAt(network, target);
  let best: JunctionExit | undefined;
  let bestM = Infinity;
  for (const exit of exits) {
    const distanceM = directedDistanceM(network, exit, target);
    if (best === undefined || distanceM < bestM) {
      best = exit;
      bestM = distanceM;
    }
  }
  return best;
}

export function directionToward(network: RoadNetwork, pos: NetPos, target: NetPos): Dir {
  const forwardM = directedDistanceM(network, pos, target);
  const reverseDir = pos.dir === 1 ? -1 : 1;
  const reverseM = directedDistanceM(network, { ...pos, dir: reverseDir }, target);
  return reverseM < forwardM ? reverseDir : pos.dir;
}

export function planSupportRide(
  network: RoadNetwork,
  pos: NetPos,
  rentals: readonly RentalPoint[],
): ({ rental: RentalPoint; distanceM: number } & { fareVnd: number; dir: Dir }) | null {
  const nearest = nearestRentalByRoad(network, pos, rentals);
  if (nearest === null) return null;
  return {
    ...nearest,
    fareVnd: supportFareVnd(nearest.distanceM),
    dir: directionToward(network, pos, rentalPos(nearest.rental)),
  };
}

export function atRentalPoint(
  pos: NetPos,
  rentals: readonly RentalPoint[],
): RentalPoint | undefined {
  validatePos(pos);
  for (const rental of rentals) requireRange('distM', rental.distM);
  return rentals.find(
    (point) =>
      point.segmentId === pos.segmentId &&
      Math.abs(point.distM - pos.distM) <= STRANDED_CONSTANTS.rentalArriveRadiusM,
  );
}

export function rentBikeAt(state: SimState, bike: { rentalVnd: number }, seed: number): SimResult {
  const paid = spend(state, bike.rentalVnd);
  const condition = rentalCondition(seed);
  if (!paid.ok) return paid;
  return {
    ok: true,
    state: { ...paid.state, fuelL: SIM_CONSTANTS.tankL, bike: condition, faults: [] },
  };
}
