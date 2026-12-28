import {
  NO_DODGE,
  RIDE_ROAD_HALF_WIDTH_M,
  sampleRouteAt,
  SPEED_SCALE,
  STANDING,
  STEER_SHOULDER_M,
  stepDodge,
  tileCoordAt,
  tileKey,
} from '@phuot/shared';
import type { Dodge, Quest, QuestPerson, SeasonId, StandingSpot } from '@phuot/shared';
import { haGiangNetwork, haGiangQuestSpots, questPeople, quests } from '@phuot/content';
import type { HaGiangSites } from '@phuot/content';
import { Group } from 'three';
import { createLedge } from '../people/ledge';
import { QuestGiver } from '../people/quest-giver';
import { wrapRad } from './life-body';
import { hasSurfaceSampler, surfaceSamplerOf } from './surface-sampler';
import type { TerrainStreamer } from './streamers';

/** Beyond this a person is a few pixels tall. */
const SHOW_M = 170;
/** Models are made ahead of time, one per frame, so that arriving at a stop does not stutter. */
const PREPARE_M = 320;
const DROP_M = 500;
/** Three people may share a stop, which is why they are plainer than the player. */
const FINENESS = 0.4;
const NOTICE_M = 30;
const PLEASED_M = 13;
const NECK_PER_S = 5;
const DODGE_REACH_M = 40;
/** The ground beside a level road lies about 0.3–0.6 m lower. */
const LEDGE_FROM_M = 1.2;
const LEDGE_LIFT_M = 0.1;

export interface QuestPeopleRider {
  x: number;
  y: number;
  headingRad: number;
  lateralM: number;
  speedMps: number;
}
export interface QuestPeopleFrame {
  /** 0 while the ride is paused. */
  dtS: number;
  rider: QuestPeopleRider;
  /** Where the ride of this frame began; left out when the bike did not ride here. */
  riddenFrom?: { x: number; y: number } | undefined;
  scene: { seasonId: SeasonId };
  terrain: Pick<TerrainStreamer, 'meshes'>;
  hidden?: boolean;
}
interface Giver {
  readonly spot: StandingSpot;
  readonly look: QuestPerson;
  readonly quest: Quest;
  /** So that neighbours do not breathe in step. */
  readonly phaseS: number;
  model?: QuestGiver | undefined;
  /** Height of the feet, known once the terrain has arrived. */
  standM?: number | undefined;
  ledge?: ReturnType<typeof createLedge> | undefined;
  neckRad: number;
  dodge: Dodge;
}

/** The people who hand out quests, each at their own place beside the stop. */
export class QuestPeopleLayer {
  readonly group = new Group();
  private readonly givers: Giver[];
  private timeS = 0;
  /** People on show right now. */
  count = 0;

  constructor(sites: HaGiangSites) {
    this.givers = haGiangQuestSpots(sites).map((spot, i) => {
      const quest = quests.find(({ id }) => id === spot.id);
      const look = questPeople.find(({ questId }) => questId === spot.id);
      if (!quest || !look) throw new Error(`Nobody asks for quest ${spot.id}`);
      return { spot, quest, look, phaseS: i * 1.7, neckRad: 0, dodge: NO_DODGE };
    });
  }

  update(frame: QuestPeopleFrame): void {
    const { rider, dtS, scene, terrain } = frame;
    this.group.visible = !frame.hidden;
    this.count = 0;
    if (frame.hidden) return;
    this.timeS += dtS;
    let mayBuild = true;
    for (const giver of this.givers) {
      const { spot, quest } = giver;
      const awayM = Math.hypot(rider.x - spot.x, rider.y - spot.y);
      if (awayM > DROP_M) this.drop(giver);
      const inSeason = !quest.seasonIds || quest.seasonIds.includes(scene.seasonId);
      if (inSeason && !giver.model && awayM < PREPARE_M && mayBuild) {
        mayBuild = false;
        giver.model = new QuestGiver(giver.look, FINENESS);
        this.group.add(giver.model.group);
      }
      if (!giver.model) continue;
      if (giver.standM === undefined) this.settle(giver, terrain);
      const shown = inSeason && awayM < SHOW_M && giver.standM !== undefined;
      giver.model.group.visible = shown;
      if (giver.ledge) giver.ledge.visible = shown;
      if (shown) {
        this.count++;
        this.place(giver, giver.model, frame, awayM);
      }
    }
  }

  /** Where the road runs along a bank, a stone ledge keeps people level with it. */
  private settle(giver: Giver, terrain: QuestPeopleFrame['terrain']): void {
    const { spot } = giver;
    const groundM = groundAt(terrain, spot);
    if (groundM === undefined) return;
    giver.standM = groundM;
    const road = haGiangNetwork.segments.find(({ id }) => id === spot.segmentId);
    if (!road) throw new Error(`Unknown road: ${spot.segmentId}`);
    const roadM = sampleRouteAt(road.points, spot.distM).elevM + LEDGE_LIFT_M;
    if (roadM - groundM < LEDGE_FROM_M) return;
    giver.standM = roadM;
    const ledge = createLedge(roadM - groundM, Math.round(spot.distM));
    ledge.position.set(spot.x, roadM, -spot.y);
    ledge.rotation.y = -spot.headingRad;
    giver.ledge = ledge;
    this.group.add(ledge);
  }

  private place(giver: Giver, model: QuestGiver, frame: QuestPeopleFrame, awayM: number): void {
    const { rider, dtS, terrain } = frame;
    const { spot } = giver;
    if (dtS > 0 && (awayM < DODGE_REACH_M || giver.dodge !== NO_DODGE)) {
      // On the asphalt the bike only passes by, however it bends towards the verge.
      const leaves = Math.abs(rider.lateralM) > RIDE_ROAD_HALF_WIDTH_M + STEER_SHOULDER_M;
      giver.dodge = stepDodge(giver.dodge, {
        dtS,
        body: { x: spot.x, y: spot.y, radiusM: STANDING.radiusM },
        rider: {
          from: frame.riddenFrom ?? rider,
          to: rider,
          headingRad: rider.headingRad,
          speedMps: leaves ? rider.speedMps * SPEED_SCALE : 0,
        },
      });
    }
    const x = spot.x + giver.dodge.dx;
    const y = spot.y + giver.dodge.dy;
    const level = giver.dodge === NO_DODGE || giver.ledge !== undefined;
    const groundM = level ? undefined : groundAt(terrain, { x, y });
    model.group.position.set(x, groundM ?? giver.standM ?? 0, -y);
    model.group.rotation.y = -spot.headingRad;
    const bearingRad = Math.atan2(rider.x - x, rider.y - y);
    const turnRad = awayM < NOTICE_M ? wrapRad(spot.headingRad - bearingRad) : 0;
    giver.neckRad += (turnRad - giver.neckRad) * Math.min(1, dtS * NECK_PER_S);
    model.pose(this.timeS + giver.phaseS, giver.neckRad, awayM < PLEASED_M);
  }

  private drop(giver: Giver): void {
    giver.model?.dispose();
    giver.model = undefined;
    giver.ledge?.geometry.dispose();
    giver.ledge?.material.dispose();
    giver.ledge?.removeFromParent();
    giver.ledge = undefined;
    giver.standM = undefined;
    giver.dodge = NO_DODGE;
  }

  dispose(): void {
    for (const giver of this.givers) this.drop(giver);
  }
}

/** Height of the drawn terrain; undefined until its tile has arrived and was indexed. */
function groundAt(
  terrain: QuestPeopleFrame['terrain'],
  { x, y }: { x: number; y: number },
): number | undefined {
  const mesh = terrain.meshes.get(tileKey(tileCoordAt({ x, y })));
  // Plants and passers-by index every tile near the road, a few milliseconds that need not be
  // spent twice in one frame.
  return mesh && hasSurfaceSampler(mesh) ? surfaceSamplerOf(mesh)(x, -y) : undefined;
}
