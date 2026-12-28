import type { Vec2 } from '../geo/projection.ts';
import type { NetworkSegment, RoadNetwork } from '../network/schema.ts';
import { placeRandom } from '../life/random.ts';
import { roadIndex } from '../poi/building-geometry.ts';
import { createRoadCentreline } from '../world/road-surface.ts';
import type { RoadCentreline } from '../world/road-surface.ts';

type Side = 1 | -1;

/** A town named on kilometre stones; its distance may lie beyond either end of the road. */
export interface RoadTown {
  readonly name: string;
  readonly atM: number;
}
export interface RoadSign {
  readonly segmentId: string;
  /** Stretch it applies to; a road can change its number on the way. */
  readonly fromM?: number;
  readonly toM?: number;
  /** Number painted on the cap, such as QL4C. */
  readonly road: string;
  readonly towns: readonly RoadTown[];
}
export interface StoneText {
  readonly name: string;
  readonly km: number;
}
export interface KmStone extends Vec2 {
  readonly segmentId: string;
  readonly distM: number;
  readonly side: Side;
  /** Height of the road beside the stone. */
  readonly elevM: number;
  /** Heading of somebody riding towards increasing distance. */
  readonly headingRad: number;
  readonly road: string;
  /** Read by riders whose distance increases. */
  readonly ahead: StoneText;
  /** Read by riders coming the other way. */
  readonly behind: StoneText;
}
export interface RoadsidePost extends Vec2 {
  readonly elevM: number;
  readonly headingRad: number;
}
export type PlantKind = 'grass' | 'flower' | 'rock';
export interface RoadsidePlant extends Vec2 {
  readonly kind: PlantKind;
  readonly turnRad: number;
  readonly scale: number;
  /** 0–1, picks one of the colours of the season. */
  readonly tint: number;
}
export interface RoadsideInput {
  readonly network: RoadNetwork;
  readonly signs: readonly RoadSign[];
  hasRail(segmentId: string, distM: number, side: Side): boolean;
  /** Buildings, landmarks and notice boards that nothing may grow into. */
  readonly keepOut: readonly { x: number; y: number; radiusM: number }[];
}
export interface Roadside {
  readonly stones: readonly KmStone[];
  posts(segmentId: string, index: number): readonly RoadsidePost[];
  plants(segmentId: string, index: number): readonly RoadsidePlant[];
}

export const ROADSIDE_CHUNK_M = 12;
export const STONE_RADIUS_M = 0.55;
/** Where things may stand: past the concrete edge, before the fields and forests start. */
export const PLANT_BAND_M = { minM: 4.35, maxM: 13 } as const;

const POST_LATERAL_M = 4.5;
/** Posts stand twice as close where the bend is tight. */
const POST_STEP_M = 3;
const POST_CURVATURE_PER_M = 1 / 130;
const TIGHT_CURVATURE_PER_M = 1 / 60;
const STONE_LATERAL_M = 5.3;
const STONE_TRIES_M = [0, 9, -9, 18, -18, 30, -30] as const;
const JUNCTION_CLEAR_M = 32;
const RAIL_LATERAL_M = 5.4;
const PLANTS_PER_SIDE = 52;
const OTHER_ROAD_CLEAR_M = 4.2;

/** Which towns a stone names: the next one in each direction, never the one it stands in. */
export function stoneText(
  towns: readonly RoadTown[],
  distM: number,
): { ahead: StoneText; behind: StoneText } | undefined {
  const sorted = [...towns].sort((a, b) => a.atM - b.atM);
  const text = (town: RoadTown): StoneText => ({
    name: town.name,
    km: Math.round(Math.abs(town.atM - distM) / 1000),
  });
  const next = sorted.find((town) => town.atM - distM >= 500);
  const last = sorted.filter((town) => distM - town.atM >= 500).at(-1);
  const [ahead, behind] = [next ?? last, last ?? next];
  return ahead && behind ? { ahead: text(ahead), behind: text(behind) } : undefined;
}

export function createRoadside(input: RoadsideInput): Roadside {
  const { network, signs, hasRail, keepOut } = input;
  const roadsNear = roadIndex(network.segments);
  const segments = new Map(network.segments.map((segment) => [segment.id, segment]));
  const lines = new Map<string, RoadCentreline>();
  const lineOf = (segment: NetworkSegment): RoadCentreline => {
    let line = lines.get(segment.id);
    if (!line) lines.set(segment.id, (line = createRoadCentreline(segment.points)));
    return line;
  };
  const junctionsM = new Map(
    network.segments.map((segment) => [
      segment.id,
      network.junctions.flatMap((junction) =>
        junction.attachments.filter((a) => a.segmentId === segment.id).map((a) => a.distM),
      ),
    ]),
  );
  const nearJunction = (segmentId: string, distM: number) =>
    junctionsM.get(segmentId)!.some((at) => Math.abs(at - distM) < JUNCTION_CLEAR_M);

  const beside = (segment: NetworkSegment, distM: number, lateralM: number) => {
    const { x, y, elevM, headingRad } = lineOf(segment).at(distM);
    return {
      x: x + Math.cos(headingRad) * lateralM,
      y: y - Math.sin(headingRad) * lateralM,
      elevM,
      headingRad,
    };
  };
  const edgesNear = (p: Vec2, reachM: number) =>
    roadsNear({ minX: p.x - reachM, maxX: p.x + reachM, minY: p.y - reachM, maxY: p.y + reachM });
  const roadDistanceM = (p: Vec2, reachM: number, edges = edgesNear(p, reachM)): number => {
    let nearest = reachM;
    for (const [a, b] of edges) {
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const t = Math.max(
        0,
        Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)),
      );
      nearest = Math.min(nearest, Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy));
    }
    return nearest;
  };
  const isFree = (p: Vec2, radiusM: number, areas = keepOut) =>
    areas.every((area) => Math.hypot(p.x - area.x, p.y - area.y) >= area.radiusM + radiusM);

  const stones = signs.flatMap((sign): KmStone[] => {
    const segment = segments.get(sign.segmentId);
    if (!segment) throw new RangeError(`Unknown segment: ${sign.segmentId}`);
    const found: KmStone[] = [];
    const { fromM = 0, toM = segment.lengthM } = sign;
    for (let km = 1; km * 1000 < segment.lengthM - 100; km++) {
      if (km * 1000 < fromM || km * 1000 >= toM) continue;
      const text = stoneText(sign.towns, km * 1000);
      if (!text) continue;
      // The right-hand side of the main direction first, as on the real road.
      const place = ([1, -1] as const)
        .flatMap((side) => STONE_TRIES_M.map((shiftM) => ({ side, distM: km * 1000 + shiftM })))
        .find(({ side, distM }) => {
          if (nearJunction(segment.id, distM) || hasRail(segment.id, distM, side)) return false;
          const at = beside(segment, distM, side * STONE_LATERAL_M);
          return (
            isFree(at, STONE_RADIUS_M + 0.3) &&
            roadDistanceM(at, STONE_LATERAL_M) > STONE_LATERAL_M - 0.8
          );
        });
      if (!place) continue;
      const { side, distM } = place;
      found.push({
        segmentId: segment.id,
        distM,
        side,
        ...beside(segment, distM, side * STONE_LATERAL_M),
        road: sign.road,
        ...text,
      });
    }
    return found;
  });

  const segmentOf = (segmentId: string): NetworkSegment => {
    const segment = segments.get(segmentId);
    if (!segment) throw new RangeError(`Unknown segment: ${segmentId}`);
    return segment;
  };

  const posts = (segmentId: string, index: number): readonly RoadsidePost[] => {
    const segment = segmentOf(segmentId);
    const line = lineOf(segment);
    const found: RoadsidePost[] = [];
    for (
      let distM = index * ROADSIDE_CHUNK_M + POST_STEP_M / 2;
      distM < Math.min((index + 1) * ROADSIDE_CHUNK_M, segment.lengthM);
      distM += POST_STEP_M
    ) {
      const curvature = line.curvatureAt(distM);
      const slot = Math.floor(distM / POST_STEP_M);
      const least = slot % 2 === 0 ? POST_CURVATURE_PER_M : TIGHT_CURVATURE_PER_M;
      if (Math.abs(curvature) < least || nearJunction(segmentId, distM)) continue;
      // Posts guard the outside of the bend, where a vehicle would leave the road.
      const side: Side = curvature > 0 ? -1 : 1;
      if ([-3, 0, 3].some((shiftM) => hasRail(segmentId, distM + shiftM, side))) continue;
      const at = beside(segment, distM, side * POST_LATERAL_M);
      if (roadDistanceM(at, POST_LATERAL_M) < OTHER_ROAD_CLEAR_M || !isFree(at, 0.2)) continue;
      if (stones.some((stone) => Math.hypot(stone.x - at.x, stone.y - at.y) < 2)) continue;
      found.push(at);
    }
    return found;
  };

  const plants = (segmentId: string, index: number): readonly RoadsidePlant[] => {
    const segment = segmentOf(segmentId);
    const fromM = index * ROADSIDE_CHUNK_M;
    const middle = lineOf(segment).at(Math.min(segment.lengthM, fromM + ROADSIDE_CHUNK_M / 2));
    const reachM = PLANT_BAND_M.maxM + ROADSIDE_CHUNK_M;
    const areas = [
      ...keepOut,
      ...stones.map(({ x, y }) => ({ x, y, radiusM: STONE_RADIUS_M })),
    ].filter((area) => Math.hypot(area.x - middle.x, area.y - middle.y) < area.radiusM + reachM);
    const edges = edgesNear(middle, reachM + PLANT_BAND_M.minM);
    const found: RoadsidePlant[] = [];
    for (const side of [-1, 1] as const) {
      // Everybody in a group rides past the same tufts, whatever the seed of the trip is.
      const random = placeRandom(0, `${segmentId}:${side}:${index}`);
      const rail = hasRail(segmentId, fromM + ROADSIDE_CHUNK_M / 2, side);
      const minM = rail ? RAIL_LATERAL_M : PLANT_BAND_M.minM;
      for (let i = 0; i < PLANTS_PER_SIDE; i++) {
        const distM = fromM + random() * ROADSIDE_CHUNK_M;
        const lateralM = minM + (PLANT_BAND_M.maxM - minM) * random() ** 1.5;
        const roll = random();
        const [turn, size, tint] = [random(), random(), random()];
        if (distM > segment.lengthM) continue;
        const { x, y } = beside(segment, distM, side * lateralM);
        // On a hairpin or near a junction the verge of one road can be the lane of another.
        if (roadDistanceM({ x, y }, PLANT_BAND_M.minM, edges) < OTHER_ROAD_CLEAR_M) continue;
        if (!isFree({ x, y }, 0, areas)) continue;
        const kind = roll < 0.03 && lateralM > 6.5 ? 'rock' : roll < 0.3 ? 'flower' : 'grass';
        found.push({ kind, x, y, turnRad: turn * 2 * Math.PI, scale: 0.75 + size * 0.75, tint });
      }
    }
    return found;
  };

  return { stones, posts, plants };
}
