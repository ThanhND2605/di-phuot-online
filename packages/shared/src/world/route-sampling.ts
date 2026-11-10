// Local (x east, y north, metres) -> world (X = x, Y = elevation up, Z = -y).
// Every mesh uses positions relative to its world anchor to preserve Float32 precision.

export interface RoutePointLike {
  x: number;
  y: number;
  elevM: number;
  distM: number;
}

export interface RouteSample extends RoutePointLike {
  // Clockwise from north: atan2(dx, dy).
  headingRad: number;
}

export const ROUTE_CHUNK_LENGTH_M = 500;

export function sampleRouteAt(points: readonly RoutePointLike[], distM: number): RouteSample;
export function sampleRouteAt(): RouteSample {
  throw new Error('not implemented');
}

export function chunkCount(lengthM: number): number;
export function chunkCount(): number {
  throw new Error('not implemented');
}

export function chunkRange(index: number, lengthM: number): { fromDistM: number; toDistM: number };
export function chunkRange(): { fromDistM: number; toDistM: number } {
  throw new Error('not implemented');
}

export function chunksInRange(distM: number, rangeM: number, lengthM: number): number[];
export function chunksInRange(): number[] {
  throw new Error('not implemented');
}
