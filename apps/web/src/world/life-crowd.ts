import {
  chunkRange,
  createCrossing,
  crossingBlocks,
  isLifeActive,
  lifeDensity,
  LIFE_CHUNK_M,
  networkDistanceM,
  sampleRouteAt,
  stepCrossing,
  zoneWeights,
} from '@phuot/shared';
import type {
  CrossingState,
  HerdSpawn,
  LifeKind,
  LifeProfile,
  LifeRules,
  LifeScene,
  LifeSpawn,
  NetPos,
  NetworkSegment,
  RoadNetwork,
  RoadsideLife,
  SeasonId,
  SoundZone,
} from '@phuot/shared';

/** Chunks are placed long before anyone in them can be seen, one per frame. */
const LOAD_M = 450;
const DROP_M = 700;
/** Nearer than this a decision stands: nobody appears or vanishes in front of the rider. */
export const KEEP_M = 120;
const SHOW_M: Record<LifeKind, number> = {
  walker: 190,
  child: 190,
  farmer: 190,
  sitter: 190,
  buffalo: 210,
  goat: 190,
  // Knee-high animals are a few pixels tall beyond this.
  pig: 150,
  dog: 150,
  chicken: 145,
};
/** Bodies grow over the last metres of their range instead of popping into view. */
const GROW_M = 25;
const GROW_S = 0.6;
const DECIDE_S = 0.5;
/** A jump of the clock or the bike means the picture was cut, so everybody may change at once. */
const CUT_CLOCK_MIN = 10;
const CUT_MOVE_M = 200;

export interface CrowdScene {
  clockMin: number;
  raining: boolean;
  seasonId: SeasonId;
  marketZoneIds: readonly string[];
}
export interface CrowdRider extends NetPos {
  x: number;
  y: number;
}
interface Presence {
  readonly kind: LifeKind;
  readonly rarity: number;
  readonly x: number;
  readonly y: number;
  readonly village: number;
  readonly zoneIds: readonly string[];
  /** Undecided until the first look at the density. */
  wanted: boolean | undefined;
  /** 0 hidden, 1 full size. */
  grown: number;
  awayM: number;
}
export interface Resident extends Presence {
  readonly spawn: LifeSpawn;
  readonly points: NetworkSegment['points'];
}
export interface Herd extends Presence {
  readonly spawn: HerdSpawn;
  readonly points: NetworkSegment['points'];
  crossing: CrossingState;
}
interface Chunk {
  readonly segment: NetworkSegment;
  readonly index: number;
  readonly key: string;
  readonly x: number;
  readonly y: number;
  readonly radiusM: number;
}
interface Neighbourhood {
  readonly residents: Resident[];
  readonly herds: Herd[];
}

/** Slow machines draw the least rare people only, so the choice never flickers. */
export function detailShare(level: number): number {
  return level >= 1 ? 1 : level >= 0.5 ? 0.6 : 0.35;
}

/** Decides who is out around the rider. Knows nothing about drawing. */
export class LifeCrowd {
  private readonly chunks: Chunk[];
  private readonly loaded = new Map<string, Neighbourhood>();
  private readonly profiles: ReadonlyMap<LifeKind, LifeProfile>;
  private readonly queue: Chunk[] = [];
  private readonly scene: LifeScene = {
    village: 0,
    clockMin: 0,
    raining: false,
    season: 'hoa-dao',
    market: false,
  };
  private sinceDecideS = Infinity;
  private lastClockMin: number | undefined;
  private lastX = NaN;
  private lastY = NaN;
  private readonly network: RoadNetwork;
  private readonly zones: readonly SoundZone[];
  private life: RoadsideLife;
  private forcedHerdId: string | undefined;

  constructor(
    network: RoadNetwork,
    rules: LifeRules,
    zones: readonly SoundZone[],
    life: RoadsideLife,
  ) {
    this.network = network;
    this.zones = zones;
    this.life = life;
    this.profiles = new Map(rules.profiles.map((profile) => [profile.kind, profile]));
    // World positions, not odometer ranges: that is what makes junctions and switchbacks work.
    this.chunks = network.segments.flatMap((segment) => {
      const count = Math.ceil(segment.lengthM / LIFE_CHUNK_M);
      return Array.from({ length: count }, (_, index) => {
        const { fromDistM, toDistM } = chunkRange(index, segment.lengthM);
        const middle = sampleRouteAt(segment.points, (fromDistM + toDistM) / 2);
        return {
          segment,
          index,
          key: `${segment.id}:${index}`,
          x: middle.x,
          y: middle.y,
          // The road can only be this far from its middle, however it bends.
          radiusM: (toDistM - fromDistM) / 2,
        };
      });
    });
  }

  /** A continued trip has its own seed: forget everybody and place the new crowd. */
  reset(life: RoadsideLife) {
    this.life = life;
    this.loaded.clear();
    this.queue.length = 0;
    this.sinceDecideS = Infinity;
    this.lastClockMin = undefined;
    this.lastX = this.lastY = NaN;
  }

  *residents(): Generator<Resident> {
    for (const near of this.loaded.values()) yield* near.residents;
  }

  *herds(): Generator<Herd> {
    for (const near of this.loaded.values()) yield* near.herds;
  }

  /** Debug: this herd is out whatever the density says. */
  forceHerd(id: string) {
    this.forcedHerdId = id;
    for (const herd of this.herds()) if (herd.spawn.id === id) herd.wanted = undefined;
  }

  /** Herds on the asphalt right now, for whoever has to stop for them. */
  blockingHerds(): Herd[] {
    return [...this.herds()].filter((herd) => herd.wanted && crossingBlocks(herd.crossing));
  }

  /** Herds that are out and still have to cross, including those waiting beside the road. */
  *herdsToCross(): Generator<Herd> {
    for (const herd of this.herds()) if (herd.wanted && herd.crossing.phase !== 'done') yield herd;
  }

  /** dtS is 0 while the ride is paused: people freeze, but chunks still load. */
  update(dtS: number, rider: CrowdRider, scene: CrowdScene, detail: number, horn: boolean) {
    const cut =
      this.lastClockMin === undefined ||
      Math.abs(scene.clockMin - this.lastClockMin) > CUT_CLOCK_MIN ||
      Math.hypot(rider.x - this.lastX, rider.y - this.lastY) > CUT_MOVE_M;
    this.lastClockMin = scene.clockMin;
    this.lastX = rider.x;
    this.lastY = rider.y;
    this.sinceDecideS += dtS;
    const decide = cut || this.sinceDecideS >= DECIDE_S;
    if (decide) {
      this.sinceDecideS = 0;
      this.stream(rider);
    }
    const next = this.queue.shift();
    const fresh = next && this.load(next);
    for (const near of this.loaded.values()) {
      const look = decide || near === fresh;
      for (const resident of near.residents)
        this.settle(resident, dtS, rider, scene, detail, look, cut);
      // Herds change the ride, so a slow machine still gets the same ones.
      for (const herd of near.herds) {
        this.settle(herd, dtS, rider, scene, 1, look, cut);
        if (herd.wanted && dtS > 0) this.walkHerd(herd, dtS, rider, horn);
      }
    }
  }

  private stream(rider: CrowdRider) {
    this.queue.length = 0;
    for (const chunk of this.chunks) {
      const awayM = Math.hypot(chunk.x - rider.x, chunk.y - rider.y) - chunk.radiusM;
      const known = this.loaded.has(chunk.key);
      if (known && awayM > DROP_M) this.loaded.delete(chunk.key);
      else if (!known && awayM <= LOAD_M) this.queue.push(chunk);
    }
    const away = (chunk: Chunk) => Math.hypot(chunk.x - rider.x, chunk.y - rider.y) - chunk.radiusM;
    this.queue.sort((a, b) => away(a) - away(b));
  }

  private load({ segment, index, key }: Chunk): Neighbourhood {
    const { points } = segment;
    const presence = (distM: number) => ({
      village: zoneWeights(this.zones, segment.id, distM).village,
      zoneIds: this.zones
        .filter(
          (zone) =>
            zone.segmentId === segment.id &&
            distM > zone.fromM - zone.fadeM &&
            distM < zone.toM + zone.fadeM,
        )
        .map((zone) => zone.id),
      wanted: undefined,
      grown: 0,
      awayM: Infinity,
    });
    const near: Neighbourhood = {
      residents: this.life.chunk(segment.id, index).map((spawn) => ({
        spawn,
        points,
        kind: spawn.kind,
        rarity: spawn.rarity,
        x: spawn.x,
        y: spawn.y,
        ...presence(spawn.distM),
      })),
      herds: this.life.herds(segment.id, index).map((spawn) => {
        const { x, y } = sampleRouteAt(points, spawn.distM);
        return {
          spawn,
          points,
          kind: spawn.kind,
          rarity: spawn.rarity,
          x,
          y,
          crossing: createCrossing(spawn),
          ...presence(spawn.distM),
        };
      }),
    };
    this.loaded.set(key, near);
    return near;
  }

  private active(who: Presence, scene: CrowdScene, detail: number): boolean {
    const profile = this.profiles.get(who.kind);
    if (!profile) return false;
    const shared = this.scene;
    shared.village = who.village;
    shared.clockMin = scene.clockMin;
    shared.raining = scene.raining;
    shared.season = scene.seasonId;
    shared.market = who.zoneIds.some((id) => scene.marketZoneIds.includes(id));
    return isLifeActive(who, lifeDensity(profile, shared) * detailShare(detail));
  }

  private settle(
    who: Resident | Herd,
    dtS: number,
    rider: CrowdRider,
    scene: CrowdScene,
    detail: number,
    look: boolean,
    cut: boolean,
  ) {
    who.awayM = Math.hypot(who.x - rider.x, who.y - rider.y);
    const first = who.wanted === undefined;
    if (first || cut || (look && who.awayM > KEEP_M))
      who.wanted = this.active(who, scene, detail) || who.spawn.id === this.forcedHerdId;
    const room = Math.max(0, Math.min(1, (SHOW_M[who.kind] - who.awayM) / GROW_M));
    const target = who.wanted ? room : 0;
    if (first || cut) who.grown = target;
    else if (who.grown < target) who.grown = Math.min(target, who.grown + dtS / GROW_S);
    else who.grown = Math.max(target, who.grown - dtS / GROW_S);
  }

  private walkHerd(herd: Herd, dtS: number, rider: CrowdRider, horn: boolean) {
    const { phase } = herd.crossing;
    // Once on the road they finish crossing, even when the rider has already gone.
    if (phase === 'done' || (phase === 'waiting' && herd.awayM > KEEP_M)) return;
    const { segmentId, distM } = herd.spawn;
    const riderAheadM =
      segmentId === rider.segmentId
        ? (distM - rider.distM) * rider.dir
        : this.aheadOverJunction(herd, rider);
    herd.crossing = stepCrossing(herd.crossing, { dtS, riderAheadM, horn });
  }

  /** On another road the odometer says nothing; the lane may be near as the crow flies only. */
  private aheadOverJunction(herd: Herd, rider: CrowdRider): number {
    const { segmentId, distM } = herd.spawn;
    const alongM = networkDistanceM(this.network, rider, {
      segmentId,
      distM,
      dir: 1,
    });
    const segment = this.network.segments.find((entry) => entry.id === rider.segmentId);
    if (!segment) return Infinity;
    const road = sampleRouteAt(segment.points, rider.distM);
    const heading = road.headingRad + (rider.dir === 1 ? 0 : Math.PI);
    const forwardM =
      (herd.x - rider.x) * Math.sin(heading) + (herd.y - rider.y) * Math.cos(heading);
    return forwardM < 0 ? -alongM : alongM;
  }
}
