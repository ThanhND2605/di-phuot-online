import type { QuestPerson } from '@phuot/shared';
import { Color } from 'three';
import type { Mesh } from 'three';
import { clamp } from '../look/shapes';
import { Person } from './person';
import { createProp, PROP_HANDS } from './props';
import { BONE } from './skeleton';

const shadeOf = (paint: string) => `#${new Color(paint).multiplyScalar(0.74).getHexString()}`;
/** Further round than this would twist the neck. */
const NECK_RAD = 0.95;

/** Somebody waiting beside the road for a rider with time for a favour. */
export class QuestGiver {
  readonly person: Person;
  private readonly prop: Mesh;
  private readonly look: QuestPerson;

  constructor(look: QuestPerson, fineness = 1) {
    this.look = look;
    this.person = new Person({ fineness });
    this.person.dress({
      ...look,
      coat: [look.coat, shadeOf(look.coat)],
      hairId: look.hair,
    });
    this.prop = createProp(look.holds, fineness);
    this.person.chest.add(this.prop);
    this.pose(0);
  }

  get group() {
    return this.person.group;
  }

  /** `lookRad` turns the head to its left, `pleased` smiles at the one who stopped. */
  pose(timeS: number, lookRad = 0, pleased = false): void {
    const { person } = this;
    const { skeleton } = person;
    skeleton.stand(timeS);
    skeleton.holdOut(PROP_HANDS[this.look.holds]);
    if (lookRad !== 0) skeleton.turn(BONE.head, 0, clamp(lookRad, -NECK_RAD, NECK_RAD));
    person.smile(pleased);
    person.animate(timeS, 0);
  }

  dispose(): void {
    this.prop.geometry.dispose();
    for (const material of [this.prop.material].flat()) material.dispose();
    this.person.dispose();
  }
}
