import type { ScenePerson } from '@phuot/shared';
import { Group, Matrix4, Vector3 } from 'three';
import type { BufferGeometry, Sphere } from 'three';
import { PAINT } from '../look/paint';
import { ellipsoid, place } from '../look/shapes';
import { HEAD_PIVOT_M, HIP_Y, hood, shell, SHOULDER_Y } from './crowd-people';
import { Figure } from './figure';
import { JOINT, LifeBatch, LifeMaterials, TINT } from './life-rig';
import { SceneBody, scenePersonGeometry } from './roadside-scene-people';

/** Eyes and fingers are hardly a pixel wide from here on. */
const NEAR_M = 32;
/** For whoever stops in the middle of a market everybody is near; the furthest stay simple. */
const NEAR_PEOPLE = 25;
/** Outfits of the simple figure. */
const [SCARF, HAT, HAIR] = [1, 2, 3] as const;

/** A villager in a hundred and thirty triangles: clothes, a head, and what covers it. */
function farPersonGeometry(): BufferGeometry {
  const f = new Figure();
  for (const side of [-1, 1]) {
    f.on(side < 0 ? JOINT.legA : JOINT.legB, [side * 0.12, HIP_Y, 0]);
    f.add(
      shell(
        [
          [0, 0.11],
          [0.76, 0.12],
        ],
        4,
      ).translate(side * 0.12, 0, 0),
      '#4a4f6b',
    );
    f.on(side < 0 ? JOINT.armLeft : JOINT.armRight, [side * 0.27, SHOULDER_Y, 0]);
    f.add(
      shell(
        [
          [SHOULDER_Y - 0.54, 0.075],
          [SHOULDER_Y + 0.05, 0.085],
        ],
        4,
      ).translate(side * 0.28, 0, 0),
      '#ffffff',
      { tint: TINT.cloth },
    );
  }
  f.on(JOINT.body);
  f.add(
    shell(
      [
        [0.66, 0.26, 0.21],
        [1.12, 0.235, 0.195],
        [SHOULDER_Y + 0.12, 0.1, 0.1],
      ],
      7,
    ),
    '#ffffff',
    { tint: TINT.cloth },
  );
  f.on(JOINT.head, [0, HEAD_PIVOT_M, 0]);
  const put = (geometry: BufferGeometry) => geometry.scale(0.88, 0.88, 0.88).translate(0, 1.67, 0);
  f.add(put(ellipsoid(0.4, 0.4, 0.39, 8, 5)), PAINT.skin, { glow: -0.8 });
  const hair = (option: 1 | 2 | 3, paint: string, tint?: typeof TINT.accent) =>
    f.add(
      put(
        hood({ a: 0.45, b: 0.44, c: 0.44, edge: (d) => (d < 60 ? 55 : 125), around: 8, rows: 2 }),
      ),
      paint,
      { option, ...(tint && { tint }) },
    );
  hair(SCARF, '#ffffff', TINT.accent);
  hair(HAIR, PAINT.hair);
  f.add(
    put(
      place(
        shell(
          [
            [0, 0.6],
            [0.42, 0.02],
          ],
          9,
        ),
        { at: [0, 0.13, 0.01] },
      ),
    ),
    '#f4d58d',
    { option: HAT },
  );
  return f.finish();
}
function farOption({ headwear }: ScenePerson): number {
  if (!headwear) return HAIR;
  // Halfway between two outfits a body wears both: a hat alone leaves the back of the head bald.
  return headwear.kind === 'straw-hat' ? (HAT + HAIR) / 2 : SCARF;
}

const SEATED_LEG_RAD = 1.35;
const SEATED = new Matrix4().makeTranslation(0, -0.36, 0);
const seated = new Matrix4();

/** People with the same key differ only in what a batch can change from body to body. */
const figureKey = ({ age, hair, trousers, headwear, holds, does }: ScenePerson): string =>
  JSON.stringify([
    age === 'elder',
    age === 'child',
    hair,
    trousers,
    headwear?.kind,
    headwear?.kind === 'beret' || headwear?.kind === 'straw-hat' ? headwear.paint : '',
    holds,
    does === 'sit' || does === 'grill',
  ]);

/** Draws nothing: a mesh made of it is only there for the sun. */
export function createUnseenMaterials(): LifeMaterials {
  const materials = new LifeMaterials();
  materials.body.colorWrite = materials.body.depthWrite = false;
  return materials;
}

export interface CrowdFrame {
  dtS: number;
  /** The rider within the scene, x along the road and z away from it. */
  rider: { x: number; z: number; headingX: number; headingZ: number };
  /** Somebody has stopped to look. */
  guest: boolean;
  /** People this close wave at whoever comes. */
  waveM: number;
  /** Share of the details that this machine can draw. */
  detail: number;
  shadows: boolean;
}

/** Everybody of a wide scene: one call for each figure nearby and one for all who are far away. */
export class SceneCrowd {
  readonly group = new Group();
  readonly bodies: SceneBody[] = [];
  private readonly batches: LifeBatch[] = [];
  private readonly figureOf: LifeBatch[] = [];
  private far: LifeBatch | undefined;
  private shade: LifeBatch | undefined;
  private awayM = new Float32Array();

  /** One figure per step; the simple one comes last. */
  *build(
    people: readonly ScenePerson[],
    materials: { readonly life: LifeMaterials; readonly unseen: LifeMaterials },
    headingRad: (person: ScenePerson) => number,
    groundM: (x: number, z: number) => number,
    bounds: Sphere,
  ): Generator<undefined, void> {
    const figures = new Map<string, LifeBatch>();
    for (const [i, person] of people.entries()) {
      const key = figureKey(person);
      let figure = figures.get(key);
      if (!figure) {
        const capacity = people.filter((other) => figureKey(other) === key).length;
        figure = this.batch(scenePersonGeometry(person), materials.life, capacity, bounds);
        figures.set(key, figure);
        yield;
      }
      this.figureOf.push(figure);
      this.bodies.push(
        new SceneBody(
          person,
          new Vector3(person.rightM, groundM(person.rightM, person.outM), person.outM),
          headingRad(person),
          i * 1.7,
          groundM,
        ),
      );
    }
    this.awayM = new Float32Array(people.length);
    this.far = this.batch(farPersonGeometry(), materials.life, people.length, bounds);
    yield;
    // A crowd in full detail would cost the sun as much as the camera.
    this.shade = this.batch(farPersonGeometry(), materials.unseen, people.length, bounds);
    this.shade.mesh.castShadow = true;
    this.shade.mesh.receiveShadow = false;
    yield;
  }

  private batch(
    geometry: BufferGeometry,
    materials: LifeMaterials,
    capacity: number,
    bounds: Sphere,
  ): LifeBatch {
    const batch = new LifeBatch(geometry, materials, capacity, false);
    batch.mesh.boundingSphere = bounds.clone();
    batch.mesh.frustumCulled = true;
    this.batches.push(batch);
    this.group.add(batch.mesh);
    return batch;
  }

  update(timeS: number, { dtS, rider, guest, waveM, detail, shadows }: CrowdFrame): void {
    const { far, shade } = this;
    if (!far || !shade) return;
    for (let i = 0; i < this.bodies.length; i++) {
      const { feet } = this.bodies[i]!;
      this.awayM[i] = Math.hypot(rider.x - feet.x, rider.z - feet.z);
    }
    // Whoever is next in line is the first one to stay simple.
    const nextM = this.awayM.sort()[NEAR_PEOPLE] ?? Infinity;
    const nearM = Math.min(nextM, NEAR_M * Math.max(0.45, detail));
    for (const batch of this.batches) batch.begin();
    for (let i = 0; i < this.bodies.length; i++) {
      const body = this.bodies[i]!;
      const dx = rider.x - body.feet.x;
      const dz = rider.z - body.feet.z;
      const awayM = Math.hypot(dx, dz);
      const passed = dx * rider.headingX + dz * rider.headingZ > 0;
      const greets = awayM < waveM && (guest || !passed);
      body.update(timeS, dtS, Math.atan2(dx, -dz), greets, guest);
      if (Math.fround(awayM) < nearM) body.addTo(this.figureOf[i]!);
      else this.addSimple(far, body);
      if (shadows) this.addSimple(shade, body);
    }
    for (const batch of this.batches) batch.end();
  }

  private addSimple(batch: LifeBatch, body: SceneBody): void {
    const { matrix, pose, person, cloth, accent } = body;
    const option = farOption(person);
    if (person.does !== 'sit') {
      batch.add(matrix, pose, option, cloth, accent);
      return;
    }
    // The simple figure has no stool of its own; it folds its legs instead.
    const { legA, legB } = pose;
    pose.legA = pose.legB = SEATED_LEG_RAD;
    batch.add(seated.multiplyMatrices(matrix, SEATED), pose, option, cloth, accent);
    pose.legA = legA;
    pose.legB = legB;
  }

  dispose(): void {
    for (const batch of this.batches) batch.dispose();
    this.group.removeFromParent();
  }
}
