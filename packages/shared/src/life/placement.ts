import type { NetworkSegment, RoadNetwork } from '../network/schema.ts';
import type { Vec2 } from '../geo/projection.ts';
import type { Obstacle } from '../ride/obstacles.ts';
import { chunkRange } from '../world/route-sampling.ts';
import { HERD_HALF_ALONG_M, HERD_REACH_M } from './crossing.ts';
import { LIFE_CHUNK_M, LIFE_ROAD_CLEAR_M, MAX_STROLL_M } from './limits.ts';
import { besideRoad } from './pose.ts';
import { pickWeighted, placeRandom } from './random.ts';
import { createLegClearance, createObstacleClearance } from './road-index.ts';
import type { LifeKind, LifeProfile, LifeRules } from './schema.ts';

type Side = 1 | -1;

export interface LifeSpawn {
  id: string;
  kind: LifeKind;
  count: number;
  segmentId: string;
  distM: number;
  side: Side;
  /** Signed, positive right of increasing distM. */
  lateralM: number;
  x: number;
  y: number;
  radiusM: number;
  strollM: number;
  /** 0–1 share of the stroll cycle, so walkers do not turn in step. */
  strollPhase: number;
  /** 0–1; the spawn is out while its kind's density is above this. */
  rarity: number;
  /** Seeded integer for clothes and coat colours. */
  variant: number;
}
export interface HerdSpawn {
  id: string;
  kind: 'goat' | 'buffalo';
  count: number;
  segmentId: string;
  distM: number;
  /** Verge the herd waits on. */
  side: Side;
  rarity: number;
}
export interface LifeStall {
  segmentId: string;
  distM: number;
  side: Side;
  /** Distance from the centreline to the front of the stall. */
  frontM: number;
}
export interface RoadsideLifeInput {
  network: RoadNetwork;
  rules: LifeRules;
  seed: number;
  villageAt(segmentId: string, distM: number): number;
  obstacles: readonly Obstacle[];
  stalls: readonly LifeStall[];
  hasRail(segmentId: string, distM: number, side: Side): boolean;
}
export interface RoadsideLife {
  chunk(segmentId: string, index: number): readonly LifeSpawn[];
  herds(segmentId: string, index: number): readonly HerdSpawn[];
}

const SLOT_M = 25;
const SLOTS_PER_CHUNK = LIFE_CHUNK_M / SLOT_M;
const JITTER_M = 7;
// Pairs within this distance along one leg are compared directly; anything further along, or on
// another road, is kept apart by the clearance from other legs.
const LEG_WINDOW_M = 40;
const RIVAL_SLOTS = Math.ceil((LEG_WINDOW_M + 2 * MAX_STROLL_M + 2 * JITTER_M) / SLOT_M);
const BODY_GAP_M = 0.1;
const TRACK_STEP_M = 1;
const VARIANTS = 1024;

const STALL_SEATS = [-1, 1] as const;
const SEAT_ALONG_M = { min: 1.7, max: 3.2 };
const SITTER_PRIORITY = 2;

const HERD_CHANCE = 0.6;
const HERD_TRIES = 16;
const HERD_COUNT = { min: 3, max: 8 };
const HERD_JUNCTION_CLEAR_M = 40;
const HERD_GAP_M = 1.2;
const HERD_KINDS = ['goat', 'buffalo'] as const;

interface Candidate {
  spawn: LifeSpawn;
  /** Samples of the whole stroll; every real pose is within slackM of one of them. */
  track: readonly Vec2[];
  slackM: number;
  priority: number;
}

export function isLifeActive(spawn: { rarity: number }, density: number): boolean {
  return spawn.rarity < density;
}

function collide(a: Candidate, b: Candidate): boolean {
  const needM = a.spawn.radiusM + b.spawn.radiusM + a.slackM + b.slackM + BODY_GAP_M;
  return a.track.some((p) => b.track.some((q) => Math.hypot(p.x - q.x, p.y - q.y) < needM));
}

const outranks = (a: Candidate, b: Candidate): boolean =>
  a.priority > b.priority || (a.priority === b.priority && a.spawn.id > b.spawn.id);

function memo<K, V>(build: (key: K) => V): (key: K) => V {
  const cache = new Map<K, V>();
  return (key) => {
    const known = cache.get(key);
    if (known !== undefined) return known;
    const value = build(key);
    cache.set(key, value);
    return value;
  };
}

/**
 * Who could stand where, for one seed. Everything here depends on the seed and the place only,
 * never on the clock or on load order, so friends sharing a seed meet the same people.
 */
export function createRoadsideLife(input: RoadsideLifeInput): RoadsideLife {
  const { network, rules, seed, villageAt, obstacles, stalls, hasRail } = input;
  if (!Number.isSafeInteger(seed)) throw new RangeError('seed must be a safe integer');
  const legsClear = createLegClearance(network);
  const obstaclesClear = createObstacleClearance(obstacles);
  const wanderers = rules.profiles.filter((profile) => profile.kind !== 'sitter');
  const seated = rules.profiles.find((profile) => profile.kind === 'sitter');
  const maxRadiusM = Math.max(...rules.profiles.map((profile) => profile.radiusM));
  const maxLateralM = Math.max(...rules.profiles.map((profile) => profile.lateral.maxM));

  function placeWeight(profile: LifeProfile, village: number): number {
    const { country, village: town } = profile.place;
    return country + (town - country) * village;
  }

  function buildSegment(segment: NetworkSegment) {
    const { id: segmentId, points, lengthM } = segment;
    const lastM = Math.min(lengthM, points.at(-1)?.distM ?? 0);
    const junctionsM = network.junctions.flatMap((junction) =>
      junction.attachments.filter((a) => a.segmentId === segmentId).map((a) => a.distM),
    );

    /** Applies the rules that need no other spawn, so the answer is the same in any order. */
    function candidate(
      profile: LifeProfile,
      place: { id: string; distM: number; side: Side; reachM: number; priority?: number },
      random: () => number,
    ): Candidate | null {
      const { id, distM, side, reachM } = place;
      const { radiusM, strollM, count } = profile;
      const lateralM = side * (profile.lateral.minM + random() * (reachM - profile.lateral.minM));
      const spawn: LifeSpawn = {
        id,
        kind: profile.kind,
        count: count.min + Math.floor(random() * (count.max - count.min + 1)),
        segmentId,
        distM,
        side,
        lateralM,
        x: 0,
        y: 0,
        radiusM,
        strollM,
        strollPhase: random(),
        rarity: random(),
        variant: Math.floor(random() * VARIANTS),
      };
      const priority = place.priority ?? random();
      if (distM - strollM < 0 || distM + strollM > lastM) return null;
      const steps = Math.ceil((2 * strollM) / TRACK_STEP_M);
      const track: Vec2[] = [];
      let slackM = 0;
      for (let i = 0; i <= steps; i++) {
        const atM = steps === 0 ? distM : distM - strollM + (2 * strollM * i) / steps;
        if (hasRail(segmentId, atM, side)) return null;
        const { x, y } = besideRoad(points, atM, lateralM);
        const previous = track.at(-1);
        // Outside a bend the walker covers more ground than the road does.
        if (previous) slackM = Math.max(slackM, 0.6 * Math.hypot(x - previous.x, y - previous.y));
        track.push({ x, y });
      }
      if (!obstaclesClear(track, radiusM + slackM + BODY_GAP_M)) return null;
      const clear = legsClear({
        track,
        segmentId,
        distM,
        clearM: LIFE_ROAD_CLEAR_M + radiusM + slackM,
        // Of two people on different legs, the one with the larger offset is this much further
        // from the other's leg than the other is, so their bodies cannot touch.
        otherLegM: Math.abs(lateralM) + 2 * maxRadiusM + slackM + BODY_GAP_M,
        windowM: LEG_WINDOW_M,
      });
      if (!clear) return null;
      const { x, y } = besideRoad(points, distM, lateralM);
      return { spawn: { ...spawn, x, y }, track, slackM, priority };
    }

    const slotCandidate = memo((key: string): Candidate | null => {
      const [sideKey, slotKey] = key.split(':');
      const slot = Number(slotKey);
      const side: Side = sideKey === 'r' ? 1 : -1;
      const id = `${segmentId}:${key}`;
      const random = placeRandom(seed, id);
      const distM = (slot + 0.5) * SLOT_M + (random() * 2 - 1) * JITTER_M;
      const kindRoll = random();
      if (distM > lastM) return null;
      const village = villageAt(segmentId, distM);
      const profile =
        wanderers[
          pickWeighted(
            wanderers.map((entry) => placeWeight(entry, village)),
            kindRoll,
          )
        ];
      if (!profile) return null;
      return candidate(profile, { id, distM, side, reachM: profile.lateral.maxM }, random);
    });
    const slotAt = (side: Side, slot: number): Candidate | null =>
      slot < 0 ? null : slotCandidate(`${side === 1 ? 'r' : 'l'}:${slot}`);

    let seats: Candidate[] | undefined;
    const allSeats = (): Candidate[] =>
      (seats ??= stalls
        .filter((stall) => stall.segmentId === segmentId)
        .flatMap((stall) =>
          STALL_SEATS.flatMap((seat) => {
            if (!seated) return [];
            const side = stall.side === 1 ? 'r' : 'l';
            const id = `${segmentId}:stall-${side}${stall.distM.toFixed(1)}:${seat === 1 ? 'b' : 'a'}`;
            const random = placeRandom(seed, id);
            const alongM = SEAT_ALONG_M.min + random() * (SEAT_ALONG_M.max - SEAT_ALONG_M.min);
            const reachM = Math.min(seated.lateral.maxM, stall.frontM - seated.radiusM);
            if (reachM < seated.lateral.minM) return [];
            const found = candidate(
              seated,
              {
                id,
                distM: stall.distM + seat * alongM,
                side: stall.side,
                reachM,
                priority: SITTER_PRIORITY,
              },
              random,
            );
            return found ? [found] : [];
          }),
        ));

    /** Every candidate of this leg that could touch something at distM. */
    function rivals(distM: number): Candidate[] {
      const slot = Math.floor(distM / SLOT_M);
      const reachM = LEG_WINDOW_M + 2 * MAX_STROLL_M;
      const found = allSeats().filter((seat) => Math.abs(seat.spawn.distM - distM) <= reachM);
      for (let i = slot - RIVAL_SLOTS; i <= slot + RIVAL_SLOTS; i++) {
        for (const side of [-1, 1] as const) {
          const other = slotAt(side, i);
          if (other) found.push(other);
        }
      }
      return found;
    }

    // Compared with raw candidates, not with survivors: a chain of survivors would make the
    // result depend on where the chain starts.
    const survives = memo(
      (own: Candidate): boolean =>
        !rivals(own.spawn.distM).some(
          (other) => other !== own && outranks(other, own) && collide(own, other),
        ),
    );

    const chunk = memo((index: number): readonly LifeSpawn[] => {
      const { fromDistM, toDistM } = chunkRange(index, lengthM);
      const own: Candidate[] = allSeats().filter(
        ({ spawn }) => spawn.distM >= fromDistM && spawn.distM < toDistM,
      );
      for (let slot = index * SLOTS_PER_CHUNK; slot < (index + 1) * SLOTS_PER_CHUNK; slot++) {
        for (const side of [-1, 1] as const) {
          const found = slotAt(side, slot);
          if (found) own.push(found);
        }
      }
      return own
        .filter(survives)
        .map((entry) => entry.spawn)
        .sort((a, b) => a.distM - b.distM);
    });

    function herdFits(distM: number): boolean {
      const halfM = HERD_HALF_ALONG_M + HERD_GAP_M;
      if (distM - halfM < 0 || distM + halfM > lastM) return false;
      if (junctionsM.some((at) => Math.abs(at - distM) < HERD_JUNCTION_CLEAR_M)) return false;
      const ground: Vec2[] = [];
      for (const alongM of [-HERD_HALF_ALONG_M, 0, HERD_HALF_ALONG_M]) {
        for (const side of [-1, 1] as const) {
          if (hasRail(segmentId, distM + alongM, side)) return false;
        }
        for (let lateralM = -HERD_REACH_M; lateralM <= HERD_REACH_M; lateralM++) {
          ground.push(besideRoad(points, distM + alongM, lateralM));
        }
      }
      // Ground samples lie at most this far from any point the herd steps on.
      const slackM = HERD_HALF_ALONG_M / 2 + 0.5;
      if (!obstaclesClear(ground, slackM)) return false;
      const clear = legsClear({
        track: ground,
        segmentId,
        distM,
        clearM: 0,
        otherLegM: maxLateralM + maxRadiusM + slackM,
        windowM: LEG_WINDOW_M,
      });
      if (!clear) return false;
      return rivals(distM).every((entry) => {
        const { spawn, track, slackM: strideM } = entry;
        if (!survives(entry)) return true;
        const apartM = HERD_HALF_ALONG_M + HERD_GAP_M + spawn.radiusM + spawn.strollM;
        if (Math.abs(spawn.distM - distM) < apartM) return false;
        // On a tight bend two verges can meet although the odometer keeps them apart.
        return track.every((p) =>
          ground.every((q) => Math.hypot(p.x - q.x, p.y - q.y) >= spawn.radiusM + strideM + 0.5),
        );
      });
    }

    const herds = memo((index: number): readonly HerdSpawn[] => {
      const { fromDistM, toDistM } = chunkRange(index, lengthM);
      const id = `${segmentId}:herd:${index}`;
      const random = placeRandom(seed, id);
      if (random() >= HERD_CHANCE) return [];
      const kindRoll = random();
      const count = HERD_COUNT.min + Math.floor(random() * (HERD_COUNT.max - HERD_COUNT.min + 1));
      const side: Side = random() < 0.5 ? -1 : 1;
      const rarity = random();
      // The herd yields to the people already standing there, by trying another spot.
      for (let i = 0; i < HERD_TRIES; i++) {
        const distM = fromDistM + random() * (toDistM - fromDistM);
        if (!herdFits(distM)) continue;
        const village = villageAt(segmentId, distM);
        const weights = HERD_KINDS.map((kind) => {
          const profile = rules.profiles.find((entry) => entry.kind === kind);
          return profile ? placeWeight(profile, village) : 0;
        });
        const kind = HERD_KINDS[pickWeighted(weights, kindRoll)];
        return kind ? [{ id, kind, count, segmentId, distM, side, rarity }] : [];
      }
      return [];
    });
    return { chunk, herds };
  }

  const segments = new Map(network.segments.map((segment) => [segment.id, segment]));
  const built = memo((segmentId: string) => {
    const segment = segments.get(segmentId);
    if (!segment) throw new RangeError(`Unknown segment: ${segmentId}`);
    return buildSegment(segment);
  });
  return {
    chunk: (segmentId, index) => built(segmentId).chunk(index),
    herds: (segmentId, index) => built(segmentId).herds(index),
  };
}
