import { LIFE_KINDS } from '@phuot/shared';
import type { LifeKind } from '@phuot/shared';
import type { BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { lifeModels } from './life-models';
import { JOINT } from './life-rig';

const models = LIFE_KINDS.map((kind): [LifeKind, BufferGeometry] => [
  kind,
  lifeModels[kind].build(),
]);
/** Vertices one body really shows, which leaves out the parts of the other outfit. */
function dressed(geometry: BufferGeometry, option: 1 | 2) {
  const [position, look, rig] = [
    geometry.getAttribute('position'),
    geometry.getAttribute('aLook'),
    geometry.getAttribute('aRig'),
  ];
  return Array.from({ length: position.count }, (_, i) => ({
    x: position.getX(i),
    y: position.getY(i),
    z: position.getZ(i),
    joint: rig.getW(i),
    pivotY: rig.getY(i),
    option: look.getY(i),
  })).filter((vertex) => vertex.option === 0 || vertex.option === option);
}

describe.each(models)('roadside model %s', (kind, geometry) => {
  it.each([1, 2] as const)('stands on the ground at its stated height in outfit %d', (option) => {
    const ys = dressed(geometry, option).map(({ y }) => y);
    expect(Math.abs(Math.min(...ys))).toBeLessThan(0.02);
    // Speech bubbles float this high above the ground.
    expect(Math.abs(Math.max(...ys) - lifeModels[kind].heightM)).toBeLessThan(0.3);
  });

  it('swings its legs from the hip height that the gait is computed with', () => {
    const legs = dressed(geometry, 1).filter(
      ({ joint }) => joint === JOINT.legA || joint === JOINT.legB,
    );
    if (kind === 'sitter') return expect(legs).toHaveLength(0);
    expect(legs.length).toBeGreaterThan(0);
    for (const { pivotY } of legs) expect(pivotY).toBeCloseTo(lifeModels[kind].legM);
  });

  it('is wide awake: every body has a head that turns, with a face in front', () => {
    const head = dressed(geometry, 2).filter(({ joint }) => joint === JOINT.head);
    // Whoever sits stretches the feet out in front.
    const body = dressed(geometry, 2).filter(
      ({ joint, y }) => joint === JOINT.body && y > lifeModels[kind].heightM / 2,
    );
    expect(head.length).toBeGreaterThan(20);
    const front = (list: typeof head) => Math.min(...list.map(({ z }) => z));
    expect(front(head)).toBeLessThan(front(body));
  });
});
