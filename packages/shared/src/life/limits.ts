import { TERRAIN_CARVE } from '../terrain/ground-sampler.ts';
import { ROUTE_CHUNK_LENGTH_M } from '../world/route-sampling.ts';

export const LIFE_CHUNK_M = ROUTE_CHUNK_LENGTH_M;
// Asphalt half width plus a hand's breadth, so nobody's feet are drawn on the road edge.
export const LIFE_ROAD_CLEAR_M = TERRAIN_CARVE.halfWidthM + 0.3;
// Placement only compares neighbours within a fixed window; longer strolls would escape it.
export const MAX_STROLL_M = 10;
