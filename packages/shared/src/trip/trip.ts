import { z } from 'zod';
import { networkDistanceM, type NetPos } from '../network/position.ts';
import type { RoadNetwork } from '../network/schema.ts';
import { FINISH_TOLERANCE_M } from '../save/stats.ts';

const slug = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Must be a lowercase slug');

export const TripSchema = z
  .object({
    mainSegmentId: slug,
    busStopId: slug,
    loopSegmentId: slug,
    progressExcludedJunctionIds: z.array(slug),
  })
  .strict();
export type Trip = z.infer<typeof TripSchema>;

export function parseTrip(input: unknown): Trip {
  return TripSchema.parse(input);
}

export function validateTrip(trip: Trip, network: RoadNetwork): void {
  const main = network.segments.find((segment) => segment.id === trip.mainSegmentId);
  if (main === undefined) throw new RangeError('Unknown main segment');
  if (!network.segments.some((segment) => segment.id === trip.loopSegmentId)) {
    throw new RangeError('Unknown loop segment');
  }
  if (!main.stops.some((stop) => stop.id === trip.busStopId)) {
    throw new RangeError('Bus stop must belong to the main segment');
  }
  const junctionIds = new Set(network.junctions.map((junction) => junction.id));
  if (trip.progressExcludedJunctionIds.some((id) => !junctionIds.has(id))) {
    throw new RangeError('Unknown excluded junction');
  }
}

// Immutable snapshots let repeated progress queries reuse the same reduced network and index.
const progressNetworks = new WeakMap<RoadNetwork, WeakMap<Trip, RoadNetwork>>();

function progressNetworkFor(network: RoadNetwork, trip: Trip): RoadNetwork {
  let trips = progressNetworks.get(network);
  const cached = trips?.get(trip);
  if (cached !== undefined) return cached;
  validateTrip(trip, network);
  const excluded = new Set(trip.progressExcludedJunctionIds);
  // Removing whole junctions preserves schema validity and avoids loop-closing shortcuts.
  const reduced = {
    ...network,
    junctions: network.junctions.filter((junction) => !excluded.has(junction.id)),
  };
  if (trips === undefined) {
    trips = new WeakMap();
    progressNetworks.set(network, trips);
  }
  trips.set(trip, reduced);
  return reduced;
}

export function tripProgressM(
  network: RoadNetwork,
  trip: Trip,
  pos: NetPos,
  loopVisited = false,
): number {
  const reduced = progressNetworkFor(network, trip);
  const segment = reduced.segments.find((segment) => segment.id === pos.segmentId);
  if (segment === undefined) throw new RangeError('Unknown progress segment');
  // Presence extrapolation may overshoot either endpoint before its next update.
  const clamped = { ...pos, distM: Math.min(Math.max(pos.distM, 0), segment.lengthM) };
  const origin: NetPos = { segmentId: trip.mainSegmentId, distM: 0, dir: 1 };
  if (loopVisited && clamped.segmentId === trip.mainSegmentId) {
    for (const junction of network.junctions) {
      if (!trip.progressExcludedJunctionIds.includes(junction.id)) continue;
      const main = junction.attachments.find((point) => point.segmentId === trip.mainSegmentId);
      const loop = junction.attachments.find((point) => point.segmentId === trip.loopSegmentId);
      if (main === undefined || loop === undefined || clamped.distM > main.distM) continue;
      return networkDistanceM(reduced, origin, { ...loop, dir: 1 }) + (main.distM - clamped.distM);
    }
  }
  return networkDistanceM(reduced, origin, clamped);
}

export function reachedBusChoice(network: RoadNetwork, trip: Trip, pos: NetPos): boolean {
  if (pos.segmentId !== trip.mainSegmentId || pos.dir !== 1) return false;
  const main = network.segments.find((segment) => segment.id === trip.mainSegmentId);
  if (main === undefined) throw new RangeError('Unknown main segment');
  // Ask at the loop junction (main end), not at the bus stop 65 m earlier, so riding on
  // past the stop is still possible and the old finish point keeps its meaning.
  return pos.distM >= main.lengthM - FINISH_TOLERANCE_M;
}

export function reachedLoopFinish(trip: Trip, pos: NetPos, loopVisited: boolean): boolean {
  return (
    loopVisited &&
    pos.segmentId === trip.mainSegmentId &&
    pos.dir === -1 &&
    pos.distM <= FINISH_TOLERANCE_M
  );
}
