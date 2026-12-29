import { besideRoad } from '../life/pose.ts';
import type { RoadNetwork } from '../network/schema.ts';
import { sampleRouteAt } from '../world/route-sampling.ts';
import { GROUND_SIZE, groundFrame, onGround } from './open-ground.ts';
import type { GroundFrame, GroundKind, OpenGround } from './open-ground.ts';
import { reachOf, SCENE_ROAD_GAP_M } from './roadside-scene.ts';
import type { PlacedScene, RoadsideScene, SceneCircle, ScenePlace } from './roadside-scene.ts';
import type { RoadsideEventSpot } from './roadside.ts';

export interface WideSceneInput {
  readonly network: RoadNetwork;
  readonly scenes: readonly RoadsideScene[];
  groundsOf(eventId: string): readonly OpenGround[] | undefined;
}

/** Circles of this size on a square grid leave no gap between them. */
const CIRCLE_M = 5;
const GRID_M = 7;
/** Trees stand at least fourteen metres from the middle of a road, so none is nearer than this. */
const TREES_FROM_M = 13;
/**
 * Riders look at it from the side long before they are there: for every metre of depth in front of
 * a scene, this much more of its length has to stay open.
 */
const WEDGE = 1.6;

/** Circles all over a rectangle on the ground. */
function cover(
  frame: GroundFrame,
  fromRightM: number,
  toRightM: number,
  fromInM: number,
  toInM: number,
): SceneCircle[] {
  if (toRightM <= fromRightM || toInM <= fromInM) return [];
  const columns = Math.ceil((toRightM - fromRightM) / GRID_M);
  const rows = Math.ceil((toInM - fromInM) / GRID_M);
  const circles: SceneCircle[] = [];
  for (let i = 0; i < columns; i++)
    for (let j = 0; j < rows; j++) {
      const rightM = fromRightM + ((i + 0.5) / columns) * (toRightM - fromRightM);
      const inM = fromInM + ((j + 0.5) / rows) * (toInM - fromInM);
      circles.push({ ...onGround(frame, rightM, inM), radiusM: CIRCLE_M });
    }
  return circles;
}

/** What has to stay open around the scene, seen from the road: a wedge that widens towards it. */
function viewOf(kind: GroundKind, frame: GroundFrame, outM: number): SceneCircle[] {
  const { alongM, deepM } = GROUND_SIZE[kind];
  const circles: SceneCircle[] = [];
  const frontM = Math.min(0, TREES_FROM_M - outM);
  for (let inM = frontM; inM < deepM; inM += GRID_M) {
    const half = alongM / 2 + WEDGE * Math.max(0, deepM * 0.6 - Math.max(0, inM)) - frontM * 0.4;
    circles.push(...cover(frame, -half, half, inM, inM + GRID_M));
  }
  return circles;
}

/**
 * Sets up a scene on its wide piece of ground. The ground was looked at when the list was made, so
 * everything has its room and everybody in a group sees the same.
 */
export function createWideScenePlacer({
  network,
  scenes,
  groundsOf,
}: WideSceneInput): (spot: RoadsideEventSpot) => PlacedScene {
  return (spot) => {
    const { segmentId, distM, side } = spot;
    const road = network.segments.find(({ id }) => id === segmentId);
    const scene = scenes.find(({ eventId }) => eventId === spot.eventId);
    const ground = groundsOf(spot.eventId)?.find(
      (entry) =>
        entry.segmentId === segmentId && entry.side === side && Math.abs(entry.distM - distM) < 0.5,
    );
    if (!road || !scene?.ground || !ground) throw new Error(`Nothing to show at ${spot.id}`);
    const { points } = road;
    const frame = groundFrame(points, ground);
    const placeAt = (at: {
      rightM: number;
      outM: number;
      turnDeg?: number | undefined;
    }): ScenePlace => ({
      ...onGround(frame, at.rightM, at.outM),
      headingRad: frame.headingRad + ((at.turnDeg ?? 0) * Math.PI) / 180,
      roadM: frame.roadM,
    });
    // Whoever stops for it stands here, however far away the scene itself begins.
    const { x, y, roadHeadingRad } = besideRoad(points, distM, side * SCENE_ROAD_GAP_M);
    const { alongM, deepM } = GROUND_SIZE[scene.ground];
    const clear = cover(frame, -alongM / 2 - 1, alongM / 2 + 1, 0.5, deepM + 1);
    const view = viewOf(scene.ground, frame, ground.outM);
    const { smoke } = scene;
    return {
      x,
      y,
      headingRad: roadHeadingRad - (side * Math.PI) / 2,
      roadM: sampleRouteAt(points, distM).elevM,
      spot,
      distM,
      people: scene.people.map((person) => ({ ...placeAt(person), person })),
      things: scene.things.map((thing) => ({ ...placeAt(thing), thing })),
      smoke: smoke && { ...placeAt(smoke), smoke },
      clear,
      view,
      reachM: reachOf({ x, y }, [...clear, ...view]),
      ground: { ...frame, kind: scene.ground },
    };
  };
}
