import { DEFAULT_CHARACTER_LOOK, HAIR_STYLES, HELMET_STYLES } from '@phuot/shared';
import type { CharacterLook } from '@phuot/shared';
import { Box3, Mesh, SkinnedMesh, Vector3 } from 'three';
import type { Object3D } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { BIKE_SEATS, BikeModel } from '../ride/bike-model';
import { Person } from './person';
import type { Outfit } from './person';
import { BONE } from './skeleton';

const looks: CharacterLook[] = (['male', 'female'] as const).flatMap((gender) =>
  HAIR_STYLES[gender].flatMap((hairId) =>
    HELMET_STYLES.map((helmetId) => ({ ...DEFAULT_CHARACTER_LOOK, gender, hairId, helmetId })),
  ),
);
const dressed = (look: CharacterLook = DEFAULT_CHARACTER_LOOK, fineness = 0.5) => {
  const person = new Person({ fineness });
  person.wear(look);
  return person;
};
const boundsOf = (person: Person) => {
  person.forgetBounds();
  return new Box3().setFromObject(person.group);
};
const placeOf = (person: Person, bone: number) => {
  person.group.updateMatrixWorld(true);
  return person.skeleton.bones[bone]!.getWorldPosition(new Vector3());
};
const trianglesOf = (root: Object3D) => {
  let count = 0;
  root.traverseVisible((node) => {
    if (node instanceof Mesh) count += node.geometry.getIndex()!.count / 3;
  });
  return count;
};

describe('person seen up close', () => {
  it('stands on the ground and stays chibi sized with every hair style', () => {
    for (const look of looks) {
      const person = dressed(look);
      person.setMounted(false);
      const { min, max } = boundsOf(person);
      expect(Math.abs(min.y), look.hairId).toBeLessThan(0.02);
      expect(max.y, look.hairId).toBeGreaterThan(2.4);
      expect(max.y, look.hairId).toBeLessThan(2.8);
      person.dispose();
    }
  });

  it('keeps every hair style inside the shell of a helmet', () => {
    const point = new Vector3();
    for (const look of looks) {
      const person = dressed(look);
      const hair = person.headgear!.tuckedHair;
      person.headgear!.group.updateMatrixWorld(true);
      const inverse = person.headgear!.group.matrixWorld.clone().invert();
      let checked = 0;
      hair.traverse((node) => {
        if (!(node instanceof Mesh)) return;
        const position = node.geometry.getAttribute('position');
        for (let i = 0; i < position.count; i++) {
          point
            .fromBufferAttribute(position, i)
            .applyMatrix4(node.matrixWorld)
            .applyMatrix4(inverse);
          if (point.y < 0.2) continue;
          checked++;
          const shell = Math.hypot(
            point.x / 0.488,
            (point.y - 0.032) / 0.486,
            (point.z - 0.022) / 0.496,
          );
          expect(shell, `${look.hairId}/${look.helmetId}`).toBeLessThan(1);
        }
      });
      expect(checked).toBeGreaterThan(0);
      person.dispose();
    }
  });

  it('holds the bars and rests its feet on the pegs, also at speed', () => {
    const person = dressed();
    for (const moving of [0, 1]) {
      person.skeleton.ride(BIKE_SEATS.rider, { moving });
      for (const [i, hand] of [BONE.handL, BONE.handR].entries())
        expect(placeOf(person, hand).distanceTo(BIKE_SEATS.rider.grips[i]!)).toBeLessThan(0.08);
      for (const [i, foot] of [BONE.footL, BONE.footR].entries()) {
        const at = placeOf(person, foot);
        // The ankle is 20 cm above the sole.
        expect(at.y - 0.2 - BIKE_SEATS.rider.pegs[i]!.y).toBeCloseTo(0.022, 2);
      }
    }
    person.dispose();
  });

  it('lifts only the left hand to greet while riding', () => {
    const person = dressed();
    person.skeleton.ride(BIKE_SEATS.rider);
    const [left, right] = [placeOf(person, BONE.handL), placeOf(person, BONE.handR)];
    person.skeleton.ride(BIKE_SEATS.rider, { wave: 1 });
    expect(placeOf(person, BONE.handL).y).toBeGreaterThan(left.y + 0.5);
    expect(placeOf(person, BONE.handR).distanceTo(right)).toBeLessThan(1e-6);
    person.dispose();
  });

  it('shows raised fingers only in the victory pose and hides parts without a trace', () => {
    const person = dressed();
    const { skeleton } = person;
    person.setMounted(false);
    skeleton.stand();
    const before = boundsOf(person);
    skeleton.victory();
    expect(skeleton.bone('fingers').scale.x).toBe(1);
    const shown = boundsOf(person);
    expect(shown.max.x).toBeGreaterThan(before.max.x);
    skeleton.stand();
    expect(skeleton.bone('fingers').scale.x).toBeLessThan(0.001);
    expect(boundsOf(person).max.x).toBeCloseTo(before.max.x);
    skeleton.show('bag', false);
    // Without bag, flag and pole only hair and scarf reach behind the back.
    expect(boundsOf(person).max.z).toBeLessThan(before.max.z - 0.1);
    skeleton.show('bag', true);
    expect(boundsOf(person).max.z).toBeCloseTo(before.max.z);
    person.dispose();
  });

  it('smiles with other eyes and mouth than its calm face', () => {
    const person = dressed();
    const visible = () =>
      (['eyes', 'calm', 'smile'] as const).filter(
        (name) => person.skeleton.bone(name).scale.x > 0.5,
      );
    expect(visible()).toEqual(['eyes', 'calm']);
    person.smile(true);
    expect(visible()).toEqual(['smile']);
    person.smile(false);
    expect(visible()).toEqual(['eyes', 'calm']);
    person.dispose();
  });

  it('is cheap enough for the player and a full group of friends', () => {
    const figure = (fineness: number) => {
      const [person, bike] = [dressed(looks[0], fineness), new BikeModel({ fineness })];
      const count = trianglesOf(person.group) + trianglesOf(bike.group);
      person.dispose();
      bike.dispose();
      return count;
    };
    expect(figure(0.7)).toBeLessThan(40_000);
    expect(figure(0.35)).toBeLessThan(18_000);
  });

  it('dresses villagers without the traveller’s gear and replaces every resource once', () => {
    const outfits: Outfit[] = [
      {
        female: false,
        coat: ['#3e5590', '#2e3f70'],
        trousers: '#4a4f6b',
        headwear: { kind: 'beret' },
      },
      {
        female: true,
        coat: ['#5aa7b8', '#3f8696'],
        trousers: '#5b4a6e',
        headwear: { kind: 'headscarf' },
        basket: 'flowers',
      },
      { female: false, coat: ['#d98e4a', '#b26e31'], trousers: '#4f5a78', hairId: 'crew' },
    ];
    const person = dressed();
    const releases: { mock: { calls: unknown[] } }[] = [];
    for (const outfit of outfits) {
      person.group.traverse((node) => {
        if (!(node instanceof Mesh)) return;
        releases.push(vi.spyOn(node.geometry, 'dispose'), vi.spyOn(node.material, 'dispose'));
      });
      person.dress(outfit);
      expect(person.headgear).toBeUndefined();
      const skinned = person.group.children.filter((child) => child instanceof SkinnedMesh);
      expect(skinned).toHaveLength(3);
      expect(Math.abs(boundsOf(person).min.y)).toBeLessThan(0.02);
    }
    person.dispose();
    for (const release of releases) expect(release.mock.calls.length).toBeGreaterThan(0);
  });
});

describe('underbone bike', () => {
  it('stands on both wheels and rolls and steers without losing the ground', () => {
    const bike = new BikeModel({ fineness: 0.5 });
    const bounds = () => {
      bike.group.updateMatrixWorld(true);
      return new Box3().setFromObject(bike.group, true);
    };
    const rest = bounds();
    expect(Math.abs(rest.min.y)).toBeLessThan(0.01);
    expect(rest.max.z - rest.min.z).toBeGreaterThan(1.9);
    bike.roll(0.7);
    bike.steer(0.1);
    expect(Math.abs(bounds().min.y)).toBeLessThan(0.02);
    expect(bounds().equals(rest)).toBe(false);
    bike.dispose();
  });
});
