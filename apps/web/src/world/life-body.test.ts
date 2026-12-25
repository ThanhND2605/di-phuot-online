import { createRoadsideLife, LIFE_CHUNK_M, LIFE_KINDS } from '@phuot/shared';
import type { LifeKind, LifeSpawn } from '@phuot/shared';
import { haGiangLifeInput, haGiangNetwork } from '@phuot/content';
import type { BufferGeometry } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { animateBody, createBodies, type Body, type BodyMotion } from './life-body';
import { lifeModels } from './life-models';

const spawns: LifeSpawn[] = [];
const geometries = new Map<LifeKind, BufferGeometry>();
beforeAll(() => {
  const life = createRoadsideLife(haGiangLifeInput(1));
  for (const segment of haGiangNetwork.segments)
    for (let i = 0; i * LIFE_CHUNK_M < segment.lengthM; i++)
      spawns.push(...life.chunk(segment.id, i));
  for (const kind of LIFE_KINDS) geometries.set(kind, lifeModels[kind].build());
});
const bodiesOf = (spawn: LifeSpawn): Body[] => createBodies({ ...spawn, headingRad: 0.7 });

/** Furthest drawn vertex from the centre of the group, seen from above. */
function spreadM(body: Body): number {
  const positions = geometries.get(body.kind)!.getAttribute('position');
  const sin = Math.sin(body.restHeadingRad);
  const cos = Math.cos(body.restHeadingRad);
  let far = 0;
  for (let i = 0; i < positions.count; i++) {
    const right = positions.getX(i) * body.scale;
    const ahead = -positions.getZ(i) * body.scale;
    const x = body.offX + right * cos + ahead * sin;
    const y = body.offY - right * sin + ahead * cos;
    far = Math.max(far, Math.hypot(x, y));
  }
  return far;
}

const motion = (patch: Partial<BodyMotion> = {}): BodyMotion => ({
  dtS: 0.05,
  timeS: 0,
  movedM: 0,
  waving: false,
  headingRad: 0,
  riderBearingRad: 0,
  riderM: 200,
  ...patch,
});
const make = (kind: LifeKind): Body =>
  createBodies({ id: kind, kind, count: 1, variant: 5, radiusM: 0.6, headingRad: 0 })[0]!;

describe('roadside groups', () => {
  it('shows exactly count individuals, all inside the reserved circle', () => {
    const worst = new Map<LifeKind, number>();
    for (const spawn of spawns.filter((_, i) => i % 3 === 0)) {
      const bodies = bodiesOf(spawn);
      expect(bodies).toHaveLength(spawn.count);
      expect(new Set(bodies.map(({ id }) => id)).size).toBe(spawn.count);
      for (const body of bodies)
        worst.set(
          body.kind,
          Math.max(worst.get(body.kind) ?? -Infinity, spreadM(body) - spawn.radiusM),
        );
    }
    expect([...worst.keys()].sort()).toEqual([...LIFE_KINDS].sort());
    // A hand or a hat brim may lean over the line by a few centimetres, nothing more.
    for (const [kind, overM] of worst) expect(overM, kind).toBeLessThan(0.08);
  });

  it('keeps the members of a group apart', () => {
    for (const spawn of spawns.filter(({ count }) => count > 1).slice(0, 2000)) {
      const bodies = bodiesOf(spawn);
      for (const [i, a] of bodies.entries())
        for (const b of bodies.slice(i + 1))
          expect(Math.hypot(a.offX - b.offX, a.offY - b.offY), a.kind).toBeGreaterThan(
            a.kind === 'chicken' ? 0.3 : 0.5,
          );
    }
  });

  it('dresses the same spawn the same way every time and different spawns differently', () => {
    const [spawn] = spawns.filter(({ kind }) => kind === 'walker');
    const look = (entry: LifeSpawn) => {
      const { cloth, accent, scale, option } = bodiesOf(entry)[0]!;
      return `${cloth.getHexString()} ${accent.getHexString()} ${scale} ${option}`;
    };
    expect(look(spawn!)).toBe(look(spawn!));
    const walkers = spawns.filter(({ kind }) => kind === 'walker').slice(0, 40);
    expect(new Set(walkers.map(look)).size).toBeGreaterThan(20);
  });
});

describe('body language', () => {
  it('takes a pose once and then holds it while no time passes', () => {
    const body = make('farmer');
    animateBody(body, motion({ dtS: 0, timeS: 3 }));
    const before = { ...body.pose };
    expect(before.armLeft).toBeGreaterThan(0.5);
    animateBody(body, motion({ dtS: 0, timeS: 9, waving: true, movedM: 1 }));
    expect(body.pose).toEqual(before);
    expect(body.walkedM).toBe(0);
  });

  it('turns a standing person to the rider and lifts the right arm to wave', () => {
    const body = make('walker');
    for (let i = 0; i < 40; i++)
      animateBody(body, motion({ timeS: i * 0.05, waving: true, riderBearingRad: 2, riderM: 20 }));
    expect(body.headingRad).toBeCloseTo(2, 1);
    expect(body.pose.armRightOut).toBeGreaterThan(2);
    for (let i = 40; i < 90; i++) animateBody(body, motion({ timeS: i * 0.05 }));
    expect(body.pose.armRightOut).toBeLessThan(0.05);
    expect(body.headingRad).toBeCloseTo(0, 1);
  });

  it('leaves a sitter on the stool and turns only the head', () => {
    const body = make('sitter');
    for (let i = 0; i < 40; i++)
      animateBody(body, motion({ timeS: i * 0.05, waving: true, riderBearingRad: 1, riderM: 20 }));
    expect(body.headingRad).toBeCloseTo(0, 5);
    expect(body.pose.headYaw).toBeLessThan(-0.8);
  });

  it('ties the gait to the distance walked, not to the clock', () => {
    const slow = make('walker');
    const fast = make('walker');
    for (let i = 0; i < 200; i++) animateBody(slow, motion({ movedM: 0.01 }));
    for (let i = 0; i < 100; i++) animateBody(fast, motion({ movedM: 0.02 }));
    expect(slow.walkedM).toBeCloseTo(fast.walkedM, 6);
    expect(slow.pose.legA).toBeCloseTo(fast.pose.legA, 2);
    expect(Math.abs(slow.pose.legA) + Math.abs(slow.pose.legB)).toBeGreaterThan(0.01);
  });
});
