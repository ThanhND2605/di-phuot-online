import { Color } from 'three';
import { NO_DODGE } from '@phuot/shared';
import type { Dodge, LifeKind, LifePersonKind } from '@phuot/shared';
import { FARMER_ARM_RAD, SITTER_ARM_RAD } from './crowd-people';
import { lifeModels } from './life-models';
import { restPose, walkLegs, type LifePoseFrame } from './life-rig';

/** One person or animal: where it is, how it is dressed and how it is moving right now. */
export interface Body {
  readonly id: string;
  readonly kind: LifeKind;
  /** Set for people only: they answer the horn. */
  readonly person: LifePersonKind | null;
  readonly option: 1 | 2;
  readonly cloth: Color;
  readonly accent: Color;
  readonly scale: number;
  /** Place inside the group, in route metres. */
  readonly offX: number;
  readonly offY: number;
  /** Where it looks when nothing is going on; clockwise from north like the road. */
  readonly restHeadingRad: number;
  readonly phase: number;
  headingRad: number;
  /** Its place while nobody rides at it, in route metres. */
  homeX: number;
  homeY: number;
  homeElevM: number;
  /** Way out of the rider's path, on top of home. */
  dodge: Dodge;
  /** Seconds left of the hop aside. */
  hopS: number;
  /** Where it is drawn, in route metres, with the ground height as elevM. */
  x: number;
  y: number;
  elevM: number;
  pitchRad: number;
  walkedM: number;
  stride: number;
  wave: number;
  bow: number;
  lookRad: number;
  readonly pose: LifePoseFrame;
  posed: boolean;
  /** Hop or sink added to the ground height while drawing. */
  riseM: number;
}

export const wrapRad = (angle: number): number => Math.atan2(Math.sin(angle), Math.cos(angle));

/** Repeatable 0–1 draws, so friends sharing a seed see the same clothes. */
export function draws(seed: number): () => number {
  let state = (Math.imul(seed + 1, 0x9e3779b1) ^ 0x5bd1e995) >>> 0;
  return () => {
    state = Math.imul(state ^ (state >>> 15), 0x2c1b3c6d) >>> 0;
    state = Math.imul(state ^ (state >>> 12), 0x297a2d39) >>> 0;
    state = (state ^ (state >>> 15)) >>> 0;
    return state / 0x100000000;
  };
}

const personKind = (kind: LifeKind): LifePersonKind | null =>
  kind === 'walker' || kind === 'child' || kind === 'farmer' || kind === 'sitter' ? kind : null;

export interface GroupPlan {
  id: string;
  kind: LifeKind;
  count: number;
  variant: number;
  radiusM: number;
  /** Heading towards the road. */
  headingRad: number;
}

/** Long animals stand along the ring, which keeps heads and tails inside the reserved circle. */
function ringM(kind: LifeKind, radiusM: number, reachM: number, halfWidthM: number): number {
  return personKind(kind) || kind === 'chicken'
    ? Math.max(0, radiusM - reachM)
    : Math.max(0, Math.sqrt(Math.max(0, radiusM ** 2 - reachM ** 2)) - halfWidthM);
}
const HALF_WIDTH_M: Partial<Record<LifeKind, number>> = { buffalo: 0.5, goat: 0.28, pig: 0.23 };

/** Dresses a group and spreads it inside its circle. */
export function createBodies(plan: GroupPlan): Body[] {
  const { id, kind, count, variant, radiusM, headingRad } = plan;
  const model = lifeModels[kind];
  const person = personKind(kind);
  const turn = draws(variant)() * Math.PI * 2;
  return Array.from({ length: count }, (_, i) => {
    const random = draws(variant * 16 + i);
    const { min, max } = model.scale;
    // The second buffalo is a calf: two grown ones do not fit on one verge.
    const young = kind === 'buffalo' && i > 0 ? 0.6 : 1;
    const crowd = kind === 'goat' && count > 3 ? 0.86 : 1;
    const scale = (min + random() * (max - min)) * young * crowd;
    const ring = ringM(kind, radiusM, model.reachM * scale, (HALF_WIDTH_M[kind] ?? 0) * scale);
    // A sixth chicken has no room on the ring.
    const middle = count === 1 || (kind === 'chicken' && i === 5);
    const around = Math.min(count, kind === 'chicken' ? 5 : count);
    const angle = turn + (i * Math.PI * 2) / around;
    const offM = middle ? 0 : ring;
    const cloth = model.coats[Math.floor(random() * model.coats.length)] ?? '#ffffff';
    const accent = model.accents[Math.floor(random() * model.accents.length)] ?? '#ffffff';
    const spread = random() * 2 - 1;
    const restHeadingRad =
      kind === 'walker' || kind === 'dog'
        ? headingRad
        : person
          ? headingRad + spread * (kind === 'child' ? 0.45 : 0.3)
          : kind === 'chicken' || middle
            ? random() * Math.PI * 2
            : angle + (spread > 0 ? Math.PI / 2 : -Math.PI / 2);
    return {
      id: `${id}#${i}`,
      kind,
      person,
      option: random() < (kind === 'chicken' ? 0.75 : kind === 'goat' ? 0.3 : 0.55) ? 1 : 2,
      cloth: new Color(cloth),
      accent: new Color(accent),
      scale,
      offX: Math.sin(angle) * offM,
      offY: Math.cos(angle) * offM,
      restHeadingRad,
      phase: random() * Math.PI * 2,
      headingRad: restHeadingRad,
      homeX: 0,
      homeY: 0,
      homeElevM: 0,
      dodge: NO_DODGE,
      hopS: 0,
      x: 0,
      y: 0,
      elevM: 0,
      pitchRad: 0,
      walkedM: 0,
      stride: 0,
      wave: 0,
      bow: 0,
      lookRad: 0,
      pose: restPose(),
      posed: false,
      riseM: 0,
    };
  });
}

const ease = (rate: number, dtS: number): number => 1 - Math.exp(-rate * dtS);
const WAVE_OUT_RAD = 2.5;
const LOOK_M = 24;
const LOOK_MAX_RAD = 1.15;
/** How far each animal lowers its head to the grass, and the share of time it stays down. */
const GRAZE: Partial<Record<LifeKind, { bowRad: number; share: number }>> = {
  buffalo: { bowRad: -0.85, share: 0.55 },
  goat: { bowRad: -1.25, share: 0.6 },
  pig: { bowRad: -0.5, share: 0.7 },
  chicken: { bowRad: -1.25, share: 0.6 },
};

const HOP_S = 0.3;
const HOP_FROM_MPS = 2;
const HOP_M = { person: 0.12, animal: 0.24 };

/** A hop per third of a second for as long as the body is in a hurry to get out of the way. */
export function hopAside(body: Body, sideMps: number, dtS: number) {
  if (dtS <= 0) return;
  body.hopS = Math.max(0, body.hopS - dtS);
  if (body.hopS === 0 && sideMps > HOP_FROM_MPS) body.hopS = HOP_S;
  const share = body.hopS / HOP_S;
  body.riseM += 4 * share * (1 - share) * (body.person ? HOP_M.person : HOP_M.animal);
}

export interface BodyMotion {
  dtS: number;
  timeS: number;
  movedM: number;
  waving: boolean;
  headingRad: number;
  /** Bearing and distance of the rider. */
  riderBearingRad: number;
  riderM: number;
}

/** Advances the pose. With dtS 0 only a newcomer takes its pose, which freezes a paused ride. */
export function animateBody(body: Body, motion: BodyMotion) {
  const { dtS, timeS, movedM, waving } = motion;
  if (dtS === 0 && body.posed) return;
  body.posed = true;
  const { kind, pose, person, phase } = body;
  const model = lifeModels[kind];
  const t = timeS + phase;
  const seated = kind === 'sitter';
  const heading = waving && !seated ? motion.riderBearingRad : motion.headingRad;
  body.headingRad = wrapRad(
    body.headingRad + wrapRad(heading - body.headingRad) * ease(movedM > 0 ? 9 : 6, dtS),
  );
  body.wave += ((waving ? 1 : 0) - body.wave) * ease(8, dtS);
  body.walkedM += movedM;
  body.stride += ((movedM > 0 ? 1 : 0) - body.stride) * ease(10, dtS);
  body.riseM = -walkLegs(
    pose,
    body.walkedM / body.scale,
    model.halfStrideM,
    model.legM,
    body.stride,
  );
  if (person) {
    const bearing = wrapRad(motion.riderBearingRad - body.headingRad);
    const looks = waving || (motion.riderM < LOOK_M && Math.abs(bearing) < 2);
    const look = looks
      ? Math.max(-LOOK_MAX_RAD, Math.min(LOOK_MAX_RAD, bearing))
      : 0.3 * Math.sin(t * 0.6);
    body.lookRad += (look - body.lookRad) * ease(5, dtS);
    // Turning right is a negative rotation about the upward axis.
    pose.headYaw = -body.lookRad;
    pose.headPitch = 0.04 * Math.sin(t * 1.3);
    let left = pose.legB * 0.9;
    let right = pose.legA * 0.9;
    if (kind === 'farmer') {
      // Lift slowly, drop fast: the rhythm of hoeing.
      const beat = (t * 0.55) % 1;
      const chop = beat < 0.65 ? beat / 0.65 : 1 - (beat - 0.65) / 0.35;
      left = right = FARMER_ARM_RAD + 0.5 * chop * (1 - body.wave);
      pose.headPitch = -0.16 * (1 - body.wave);
    } else if (seated) {
      const sip = Math.max(0, Math.sin(t * 0.45) - 0.75) * 4;
      left = SITTER_ARM_RAD + 0.95 * sip;
      right = SITTER_ARM_RAD - 0.1;
    }
    pose.armLeft = left;
    pose.armRight = right * (1 - body.wave);
    pose.armRightOut = body.wave * (WAVE_OUT_RAD + 0.3 * Math.sin(t * 9));
    if (kind === 'child') body.riseM += body.wave * 0.12 * Math.abs(Math.sin(t * 7));
    return;
  }
  const graze = GRAZE[kind];
  if (graze) {
    const down = body.stride < 0.2 && Math.sin(t * 0.5) > Math.cos(Math.PI * graze.share);
    body.bow += ((down ? 1 : 0) - body.bow) * ease(kind === 'chicken' ? 12 : 3, dtS);
    const nibble =
      kind === 'chicken' ? 0.35 * Math.max(0, Math.sin(t * 9)) : 0.06 * Math.sin(t * 4);
    pose.headPitch = body.bow * (graze.bowRad + nibble);
    pose.headYaw = (1 - body.bow) * 0.4 * Math.sin(t * 0.7);
  } else {
    pose.headPitch = 0.06 * Math.sin(t * 2.2);
    pose.headYaw = 0.45 * Math.sin(t * 0.8);
  }
  if (kind === 'dog') pose.tail = 0.55 * Math.sin(t * (motion.riderM < LOOK_M ? 15 : 8));
  else if (kind === 'buffalo') pose.tail = 0.6 * Math.sin(t * 1.4) ** 3;
  else pose.tail = 0.25 * Math.sin(t * 5) * Math.max(0, Math.sin(t * 0.8));
}
