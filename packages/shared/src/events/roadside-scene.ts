import { z } from 'zod';
import type { Vec2 } from '../geo/projection.ts';
import { createObstacleClearance } from '../life/road-index.ts';
import { besideRoad } from '../life/pose.ts';
import type { RoadNetwork } from '../network/schema.ts';
import { bounds, rectangle, roadGap, roadIndex } from '../poi/building-geometry.ts';
import type { Obstacle } from '../ride/obstacles.ts';
import { sampleRouteAt } from '../world/route-sampling.ts';
import { GROUND_KINDS, GROUND_SIZE } from './open-ground.ts';
import type { GroundFrame, GroundKind } from './open-ground.ts';
import type { RoadsideEventSpot } from './roadside.ts';
import type { EventDef } from './schema.ts';

/**
 * The bike reaches this far from the centre line (half the road, the shoulder and its own radius);
 * whatever waits beside the road starts beyond.
 */
export const SCENE_ROAD_GAP_M = 4.9;
/** Half the room a person takes up, bent over or with an arm out. */
export const SCENE_PERSON_RADIUS_M = 0.5;

/** Half the room each kind of thing takes up: to its right and towards the road. */
export const SCENE_THINGS = {
  brazier: { rightM: 0.5, roadM: 0.35 },
  'corn-baskets': { rightM: 1.15, roadM: 0.45 },
  parasol: { rightM: 1.7, roadM: 1.7 },
  stool: { rightM: 0.25, roadM: 0.25 },
  'tea-table': { rightM: 0.6, roadM: 0.55 },
  'kettle-stove': { rightM: 0.45, roadM: 0.4 },
  'thatch-roof': { rightM: 1.9, roadM: 1.3 },
  'cake-stall': { rightM: 1.6, roadM: 1.2 },
  'goods-stall': { rightM: 1.6, roadM: 1.2 },
  'new-year-pole': { rightM: 0.45, roadM: 0.45 },
  'straw-stack': { rightM: 1.25, roadM: 1.25 },
  'straw-fire': { rightM: 0.7, roadM: 0.65 },
  'bird-banner': { rightM: 0.4, roadM: 0.4 },
  'water-mat': { rightM: 0.75, roadM: 0.5 },
  'cake-griddle': { rightM: 0.5, roadM: 0.5 },
  buckwheat: { rightM: 1.3, roadM: 0.65 },
  'peach-stall': { rightM: 1.65, roadM: 1.35 },
  'orange-stall': { rightM: 1.65, roadM: 1.35 },
  'brocade-stall': { rightM: 1.65, roadM: 1.35 },
  'pot-stall': { rightM: 1.65, roadM: 1.35 },
  'sweet-stall': { rightM: 1.65, roadM: 1.35 },
  'piglet-baskets': { rightM: 1.15, roadM: 0.5 },
  cauldron: { rightM: 0.75, roadM: 0.75 },
  'low-table': { rightM: 0.6, roadM: 0.6 },
  'blossom-tree': { rightM: 1.05, roadM: 1.05 },
  'parked-bike': { rightM: 0.45, roadM: 1 },
  'market-gate': { rightM: 2.75, roadM: 0.3 },
  /** Only the pole stands on the ground; the string runs to the next one. */
  'flag-line': { rightM: 0.2, roadM: 0.2 },
  'thresh-mat': { rightM: 2.6, roadM: 1.9 },
  'buffalo-cart': { rightM: 1, roadM: 1.9 },
  /** Its string ends in the hand of the child who stands here. */
  'high-kite': { rightM: 0.8, roadM: 0.8 },
} as const;
export type SceneThingKind = keyof typeof SCENE_THINGS;

const HexSchema = z.string().regex(/^#[0-9a-f]{6}$/);
const place = {
  /** Metres to the right of somebody who stands there and looks at the road. */
  rightM: z.number().min(-16).max(16),
  /** Metres from the centre line. */
  outM: z.number().min(SCENE_ROAD_GAP_M).max(9),
  /** Clockwise from looking straight at the road. */
  turnDeg: z.number().min(-180).max(180).optional(),
};

/** Dressed by work and age, nothing else. */
const looks = {
  age: z.enum(['child', 'adult', 'elder']),
  female: z.boolean(),
  /** Share of a grown-up's height. */
  size: z.number().min(0.6).max(1.1).optional(),
  coat: HexSchema,
  trousers: HexSchema,
  hair: z.enum(['short', 'bun', 'long', 'twin-buns']),
  headwear: z
    .strictObject({ kind: z.enum(['beret', 'headscarf', 'cap', 'straw-hat']), paint: HexSchema })
    .optional(),
  /** What the body is busy with until a rider comes near. */
  does: z.enum(['grill', 'sit', 'stand', 'offer', 'harvest', 'kite', 'haggle', 'thresh', 'point']),
  /** A tool of the right hand, or something held out with the left one. */
  holds: z
    .enum([
      'fan',
      'corn',
      'cup',
      'bowl',
      'sickle',
      'flowers',
      'pinwheel',
      'cake',
      'peach-branch',
      'sheaf',
    ])
    .optional(),
};
const ScenePersonSchema = z.strictObject({ ...place, ...looks });

/** Beside a wide piece of ground everything is measured from the middle of its front edge. */
const widePlace = {
  rightM: z.number().min(-45).max(45),
  outM: z.number().min(0).max(40),
  turnDeg: place.turnDeg,
};
const spotOnGround = z.strictObject({ rightM: widePlace.rightM, outM: widePlace.outM });
const WidePersonSchema = z.strictObject({
  ...widePlace,
  ...looks,
  /** Walks there and back all day long. */
  walkTo: spotOnGround.optional(),
  /** Runs there to greet a rider who has stopped. */
  runTo: spotOnGround.optional(),
});
export type ScenePerson = z.infer<typeof WidePersonSchema>;

const thingParts = {
  kind: z.enum(Object.keys(SCENE_THINGS) as [SceneThingKind, ...SceneThingKind[]]),
  /** The colour that tells this place from others at a distance, and its partner. */
  paint: HexSchema.optional(),
  trim: HexSchema.optional(),
  /** Metres above the ground, for what flies or towers. */
  heightM: z.number().min(2).max(30).optional(),
};
const SceneThingSchema = z.strictObject({ ...place, ...thingParts });
const WideThingSchema = z.strictObject({
  ...widePlace,
  ...thingParts,
  /** How far a kite has drifted from the hand, or where the string of flags ends. */
  driftRightM: z.number().min(-40).max(40).optional(),
  driftOutM: z.number().min(-40).max(40).optional(),
  shape: z.enum(['flute', 'bird', 'fish']).optional(),
});
export type SceneThing = z.infer<typeof WideThingSchema>;

const smokeParts = {
  /** Where it leaves the fire or the pot, metres above the ground. */
  fromM: z.number().min(0).max(4),
  paint: HexSchema,
  /** 1 is a wood fire; steam is thinner. */
  size: z.number().min(0.4).max(1.2),
};
const SceneSmokeSchema = z.strictObject({
  rightM: place.rightM,
  outM: place.outM,
  ...smokeParts,
});
const WideSmokeSchema = z.strictObject({
  rightM: widePlace.rightM,
  outM: widePlace.outM,
  ...smokeParts,
  size: z.number().min(0.2).max(1.2),
  /** What can be seen from afar as a whole needs no column above the trees. */
  tallM: z.number().min(3).max(30),
});
export type SceneSmoke = z.infer<typeof SceneSmokeSchema> &
  Partial<Pick<z.infer<typeof WideSmokeSchema>, 'tallM'>>;

const SmallSceneSchema = z.strictObject({
  eventId: z.string().min(1),
  /** The first one is the host, who is there wherever the scene ends up. */
  people: z.array(ScenePersonSchema).min(1).max(5),
  things: z.array(SceneThingSchema).min(1).max(14),
  /** A slow column above the fire that riders see before anything else. */
  smoke: SceneSmokeSchema.optional(),
});
const WideSceneSchema = z.strictObject({
  eventId: z.string().min(1),
  /** The wide piece of ground that all of this fills. */
  ground: z.enum(GROUND_KINDS),
  people: z.array(WidePersonSchema).min(1).max(32),
  things: z.array(WideThingSchema).min(1).max(90),
  smoke: WideSmokeSchema.optional(),
});
export type WideScene = z.infer<typeof WideSceneSchema>;
export type RoadsideScene = (z.infer<typeof SmallSceneSchema> & { ground?: undefined }) | WideScene;

/** Every event that waits beside the road has exactly one scene, and every scene its event. */
export function parseRoadsideScenes(data: unknown, events: readonly EventDef[]): RoadsideScene[] {
  const scenes: RoadsideScene[] = z.array(z.union([SmallSceneSchema, WideSceneSchema])).parse(data);
  const waiting = new Set(events.filter(({ roadside }) => roadside).map(({ id }) => id));
  const seen = new Set<string>();
  for (const scene of scenes) {
    const { eventId, people, things } = scene;
    if (!waiting.has(eventId)) throw new Error(`Scene without a roadside event: ${eventId}`);
    if (seen.has(eventId)) throw new Error(`Two scenes for one event: ${eventId}`);
    seen.add(eventId);
    if (scene.ground) {
      staysOnGround(scene);
      continue;
    }
    for (const { outM, reachM } of [
      ...people.map((person) => ({ ...person, reachM: SCENE_PERSON_RADIUS_M })),
      ...things.map((thing) => ({ ...thing, reachM: roadReachM(thing) })),
    ])
      if (outM - reachM < SCENE_ROAD_GAP_M - 1e-9)
        throw new Error(`Scene of ${eventId} reaches into the way of the bike`);
  }
  for (const id of waiting) if (!seen.has(id)) throw new Error(`Event without a scene: ${id}`);
  return scenes;
}
function roadReachM({ kind, turnDeg = 0 }: Pick<SceneThing, 'kind' | 'turnDeg'>): number {
  const room = SCENE_THINGS[kind];
  const turn = (turnDeg * Math.PI) / 180;
  return Math.abs(Math.sin(turn)) * room.rightM + Math.abs(Math.cos(turn)) * room.roadM;
}
/** The list of open ground promises room for its size and not a step further. */
function staysOnGround({ eventId, ground, people, things }: WideScene): void {
  const { alongM, deepM } = GROUND_SIZE[ground];
  const reach = SCENE_PERSON_RADIUS_M;
  for (const { rightM, outM, sideM, deep } of [
    ...people
      .flatMap((person) => [person, person.walkTo, person.runTo])
      .flatMap((at) => (at ? [{ ...at, sideM: reach, deep: reach }] : [])),
    ...things.map((thing) => ({
      ...thing,
      sideM: roadReachM({ ...thing, turnDeg: (thing.turnDeg ?? 0) + 90 }),
      deep: roadReachM(thing),
    })),
  ])
    if (Math.abs(rightM) + sideM > alongM / 2 || outM - deep < 0 || outM + deep > deepM)
      throw new Error(`Scene of ${eventId} leaves its ground at ${rightM}, ${outM}`);
}

/** Local metres, x east and y north. */
export interface ScenePlace extends Vec2 {
  /** Clockwise from north. */
  readonly headingRad: number;
  /** Height of the road next to it. */
  readonly roadM: number;
}
export interface PlacedScene extends ScenePlace {
  readonly spot: RoadsideEventSpot;
  /** Where the middle of the scene is; a stone may have pushed it away from the place itself. */
  readonly distM: number;
  readonly people: readonly (ScenePlace & { readonly person: ScenePerson })[];
  readonly things: readonly (ScenePlace & { readonly thing: SceneThing })[];
  readonly smoke?: (ScenePlace & { readonly smoke: SceneSmoke }) | undefined;
  /** Ground that plants and passers-by leave free. */
  readonly clear: readonly SceneCircle[];
  /** Ground without trees and houses, which would hide a wide scene from the road. */
  readonly view: readonly SceneCircle[];
  /** All circles lie within this distance of the scene. */
  readonly reachM: number;
  /** The wide piece of ground that this scene fills, if it needs one. */
  readonly ground?: (GroundFrame & { readonly kind: GroundKind }) | undefined;
}
export interface SceneCircle extends Vec2 {
  readonly radiusM: number;
}
/** How far the circles of a scene reach, so that others can pass it by quickly. */
export const reachOf = (at: Vec2, circles: readonly SceneCircle[]): number =>
  Math.max(0, ...circles.map(({ x, y, radiusM }) => Math.hypot(x - at.x, y - at.y) + radiusM));
export interface RoadsideSceneInput {
  readonly network: RoadNetwork;
  readonly scenes: readonly RoadsideScene[];
  /** Stones, signs, buildings and whoever stands beside the road already. */
  readonly obstacles: readonly Obstacle[];
  hasRail(segmentId: string, distM: number, side: 1 | -1): boolean;
}

/** Nearest first: riders stop at the place, so its scene must stay in front of them. */
const SHIFTS_M = [0, 2, -2, 4, -4, 6, -6, 8, -8, 10, -10, 12, -12];
const SAMPLE_M = 0.6;
const THING_GAP_M = 0.15;
const CLEAR_EXTRA_M = 0.35;
/** Losing the host costs more than everything else together. */
const COST = { host: 1000, item: 10, rail: 1 };

interface Placed extends ScenePlace {
  distM: number;
  outM: number;
  /** Straight at the road. */
  facingRad: number;
}
/** Points all over a rectangle around a place, from behind it to in front of it. */
function grid(
  at: Vec2,
  headingRad: number,
  halfRightM: number,
  backM: number,
  frontM: number,
): Vec2[] {
  const [sin, cos] = [Math.sin(headingRad), Math.cos(headingRad)];
  const across = Math.ceil((2 * halfRightM) / SAMPLE_M);
  const deep = Math.ceil((frontM - backM) / SAMPLE_M);
  const points: Vec2[] = [];
  for (let i = 0; i <= across; i++)
    for (let j = 0; j <= deep; j++) {
      const right = ((2 * i) / across - 1) * halfRightM;
      const forward = backM + ((frontM - backM) * j) / deep;
      points.push({
        x: at.x + right * cos + forward * sin,
        y: at.y - right * sin + forward * cos,
      });
    }
  return points;
}

/**
 * Sets up the scene of a place. Everything follows the bends of its road piece by piece, because a
 * stiff group would swing over the asphalt on the inside of a hairpin. Only fixed data goes in, so
 * everybody in a group sees the same scene.
 */
export function createScenePlacer({
  network,
  scenes,
  obstacles,
  hasRail,
}: RoadsideSceneInput): (spot: RoadsideEventSpot) => PlacedScene {
  const roads = new Map(network.segments.map((segment) => [segment.id, segment]));
  const edgesIn = roadIndex(network.segments);
  const isClear = createObstacleClearance(obstacles);

  return (spot) => {
    const { segmentId, side } = spot;
    const road = roads.get(segmentId);
    const scene = scenes.find(({ eventId }) => eventId === spot.eventId);
    if (!road || !scene || scene.ground) throw new Error(`Nothing to show at ${spot.id}`);

    const placeAt = (
      middleM: number,
      { rightM, outM, turnDeg = 0 }: Pick<SceneThing, 'rightM' | 'outM' | 'turnDeg'>,
    ): Placed => {
      // Facing the road from its right side, the right hand points along it.
      const distM = middleM + side * rightM;
      const { x, y, roadHeadingRad } = besideRoad(road.points, distM, side * outM);
      const facingRad = roadHeadingRad - (side * Math.PI) / 2;
      return {
        x,
        y,
        distM,
        outM,
        facingRad,
        headingRad: facingRad + (turnDeg * Math.PI) / 180,
        roadM: sampleRouteAt(road.points, distM).elevM,
      };
    };
    const isFree = (at: Placed, halfRightM: number, halfRoadM: number): boolean => {
      const outline = rectangle(at, at.headingRad, halfRightM, halfRoadM);
      if (
        edgesIn(bounds(outline, SCENE_ROAD_GAP_M)).some(
          (edge) => roadGap(outline, edge) < SCENE_ROAD_GAP_M,
        )
      )
        return false;
      // Riders look at it from the road, so nothing may stand in front of it either.
      const track = [
        ...grid(at, at.headingRad, halfRightM, -halfRoadM, halfRoadM),
        ...grid(at, at.facingRad, halfRightM, 0, at.outM - SCENE_ROAD_GAP_M),
      ];
      return isClear(track, THING_GAP_M);
    };
    const setUp = (middleM: number) => {
      let cost = 0;
      const people: (Placed & { person: ScenePerson })[] = [];
      const things: (Placed & { thing: SceneThing })[] = [];
      const isKept = (at: Placed, rightM: number, roadM: number, lost: number): boolean => {
        if (hasRail(segmentId, at.distM, side)) cost += COST.rail;
        const free = isFree(at, rightM, roadM);
        if (!free) cost += lost;
        return free;
      };
      for (const [i, person] of scene.people.entries()) {
        const at = placeAt(middleM, person);
        const lost = i === 0 ? COST.host : COST.item;
        // A body is as deep as it is wide, whichever way it looks.
        const room = { ...at, headingRad: at.facingRad };
        if (isKept(room, SCENE_PERSON_RADIUS_M, SCENE_PERSON_RADIUS_M, lost) || i === 0)
          people.push({ ...at, person });
      }
      for (const thing of scene.things) {
        const at = placeAt(middleM, thing);
        const { rightM, roadM } = SCENE_THINGS[thing.kind];
        if (isKept(at, rightM, roadM, COST.item)) things.push({ ...at, thing });
      }
      return { cost, people, things };
    };

    let middleM = spot.distM;
    let best: ReturnType<typeof setUp> | undefined;
    for (const shiftM of SHIFTS_M) {
      const found = setUp(spot.distM + shiftM);
      if (best && found.cost >= best.cost) continue;
      best = found;
      middleM = spot.distM + shiftM;
      if (found.cost === 0) break;
    }
    const { people, things } = best!;
    const { smoke } = scene;
    const middle = placeAt(middleM, { rightM: 0, outM: SCENE_ROAD_GAP_M });
    const clear = [
      ...people.map(({ x, y }) => ({ x, y, radiusM: SCENE_PERSON_RADIUS_M + CLEAR_EXTRA_M })),
      ...things.map(({ x, y, thing }) => {
        const { rightM, roadM } = SCENE_THINGS[thing.kind];
        return { x, y, radiusM: Math.hypot(rightM, roadM) + CLEAR_EXTRA_M };
      }),
    ];
    return {
      ...middle,
      spot,
      people,
      things,
      smoke: smoke && { ...placeAt(middleM, smoke), smoke },
      clear,
      view: [],
      reachM: reachOf(middle, clear),
    };
  };
}
