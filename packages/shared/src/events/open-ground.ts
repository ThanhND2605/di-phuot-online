import { z } from 'zod';
import type { Vec2 } from '../geo/projection.ts';
import { besideRoad } from '../life/pose.ts';
import type { RoadNetwork } from '../network/schema.ts';
import type { RoutePointLike } from '../world/route-sampling.ts';
import { sampleRouteAt } from '../world/route-sampling.ts';

/**
 * Wide pieces of ground beside the roads: room for a whole market, a rice field or a meadow. The
 * trip rule cannot see the terrain, so `pnpm data:meadows` looks for them once and for all.
 */
export const GROUND_KINDS = ['market', 'field', 'meadow'] as const;
export type GroundKind = (typeof GROUND_KINDS)[number];

/** Metres along the road and away from it that a scene of each kind may use. */
export const GROUND_SIZE: Readonly<Record<GroundKind, { alongM: number; deepM: number }>> = {
  market: { alongM: 56, deepM: 24 },
  field: { alongM: 86, deepM: 38 },
  meadow: { alongM: 80, deepM: 28 },
};
/**
 * Where the rice of a field still stands: to the right of this line, seen by somebody who looks at
 * the road. The harvesters of the scene work along it, so both have to know it.
 */
export const cutEdgeM = (inM: number): number => 3 - 0.28 * inM + 1.2 * Math.sin(inM * 0.45);
/** Children play this far from the asphalt, also when they run to meet somebody. */
export const MEADOW_ROAD_GAP_M = 20;

const slug = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
const OpenGroundSchema = z.strictObject({
  segmentId: slug,
  distM: z.number().finite().nonnegative(),
  /** 1 is the right of somebody riding towards increasing distance. */
  side: z.union([z.literal(1), z.literal(-1)]),
  /** From the centre line to the middle of the front edge. */
  outM: z.number().min(5).max(60),
  /** Clockwise from lying exactly along the road, which may bend within the length of a scene. */
  turnDeg: z.number().min(-30).max(30),
});
export type OpenGround = z.infer<typeof OpenGroundSchema>;

export const OpenGroundFileSchema = z.strictObject({
  schemaVersion: z.literal(1),
  networkId: slug,
  generatedAt: z.iso.datetime(),
  grounds: z.strictObject({
    market: z.array(OpenGroundSchema),
    field: z.array(OpenGroundSchema),
    meadow: z.array(OpenGroundSchema),
  }),
});
export type OpenGroundFile = z.infer<typeof OpenGroundFileSchema>;

export function parseOpenGroundFile(
  data: unknown,
  network: Pick<RoadNetwork, 'id' | 'segments'>,
): OpenGroundFile {
  const file = OpenGroundFileSchema.parse(data);
  if (file.networkId !== network.id) throw new Error(`Open ground of ${file.networkId}`);
  const lengths = new Map(network.segments.map(({ id, lengthM }) => [id, lengthM]));
  for (const kind of GROUND_KINDS)
    for (const { segmentId, distM } of file.grounds[kind])
      if (distM > (lengths.get(segmentId) ?? -1))
        throw new Error(`Open ground beyond its road: ${segmentId}@${distM}`);
  return file;
}

/** Where the front edge of a piece of ground lies and which way it looks. */
export interface GroundFrame extends Vec2 {
  /** Towards the road; clockwise from north. */
  readonly headingRad: number;
  /** Height of the road in front of it. */
  readonly roadM: number;
}

export function groundFrame(
  points: readonly RoutePointLike[],
  { distM, side, outM, turnDeg }: Omit<OpenGround, 'segmentId'>,
): GroundFrame {
  const { x, y, roadHeadingRad } = besideRoad(points, distM, side * outM);
  return {
    x,
    y,
    headingRad: roadHeadingRad - (side * Math.PI) / 2 + (turnDeg * Math.PI) / 180,
    roadM: sampleRouteAt(points, distM).elevM,
  };
}

/**
 * A stiff group, unlike the small scenes: lines beside a bend run into each other long before the
 * far end of a field. rightM as seen by somebody who looks at the road, inM from the front edge.
 */
export function onGround(
  { x, y, headingRad }: Pick<GroundFrame, 'x' | 'y' | 'headingRad'>,
  rightM: number,
  inM: number,
): Vec2 {
  const [sin, cos] = [Math.sin(headingRad), Math.cos(headingRad)];
  return { x: x + rightM * cos - inM * sin, y: y - rightM * sin - inM * cos };
}
