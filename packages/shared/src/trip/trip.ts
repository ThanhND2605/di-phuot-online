import { z } from 'zod';
import type { NetPos } from '../network/position.ts';
import type { RoadNetwork } from '../network/schema.ts';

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
  void input;
  throw new Error('not implemented');
}

export function validateTrip(trip: Trip, network: RoadNetwork): void {
  void trip;
  void network;
  throw new Error('not implemented');
}

export function tripProgressM(network: RoadNetwork, trip: Trip, pos: NetPos): number {
  void network;
  void trip;
  void pos;
  throw new Error('not implemented');
}

export function reachedBusChoice(network: RoadNetwork, trip: Trip, pos: NetPos): boolean {
  void network;
  void trip;
  void pos;
  throw new Error('not implemented');
}

export function reachedLoopFinish(trip: Trip, pos: NetPos, loopVisited: boolean): boolean {
  void trip;
  void pos;
  void loopVisited;
  throw new Error('not implemented');
}
