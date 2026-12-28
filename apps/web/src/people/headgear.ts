import { characterColorHex } from '@phuot/shared';
import type { CharacterLook } from '@phuot/shared';
import { Group, Mesh } from 'three';
import type { BufferGeometry, Material } from 'three';
import { currentFineness, relativeTo, Sculpt } from '../look/shapes';
import { sharedGeometry } from '../look/shared-geometry';
import { ToonMaterial } from '../look/toon';
import { addBrows, addBun, addEars, addHair, addHelmet, assertHair } from './head';
import { SIDES } from './skeleton';

function buildHeadgear(look: CharacterLook, color: string): BufferGeometry[] {
  const parts: BufferGeometry[] = [];
  const closed = look.helmetId !== 'half';
  for (const tucked of [false, true]) {
    const hair = new Sculpt();
    addHair(hair, look, tucked);
    if (!tucked) {
      addEars(hair);
      addBrows(hair, look.gender === 'female');
    }
    parts.push(hair.build());
    if (look.hairId !== 'twin-buns') continue;
    for (const side of SIDES) {
      const bun = new Sculpt();
      addBun(bun, side, tucked, tucked && closed);
      parts.push(bun.build());
    }
  }
  const cap = new Sculpt();
  addHelmet(cap, look, color);
  parts.push(relativeTo(cap.build(), color));
  return parts;
}

export type Headgear = ReturnType<typeof createHeadgear>;

/**
 * Hair and helmet round the middle of the skull. Both hair versions are built at once, because
 * taking the helmet off must not cost a rebuild.
 */
export function createHeadgear(look: CharacterLook) {
  assertHair(look);
  const group = new Group();
  const [helmet, fullHair, tuckedHair] = [new Group(), new Group(), new Group()];
  helmet.name = 'helmet';
  fullHair.name = `hair-full-${look.hairId}`;
  tuckedHair.name = `hair-tucked-${look.hairId}`;
  group.add(fullHair, tuckedHair, helmet);
  const color = characterColorHex(look.helmetColor);
  const strands = new ToonMaterial({ vertexColors: true });
  const shell = new ToonMaterial({ color, vertexColors: true });
  const { gender, hairId, helmetId, helmetColor } = look;
  const shapes = sharedGeometry(
    ['headgear', currentFineness(), gender, hairId, helmetId, helmetColor],
    () => buildHeadgear(look, color),
  );
  const parts = shapes.parts.values();
  const add = (parent: Group, material: Material) => {
    const mesh = new Mesh(parts.next().value!, material);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
  };
  // In the order of buildHeadgear: hair and buns of each version, then the helmet.
  for (const parent of [fullHair, tuckedHair])
    for (let i = 0; i < (hairId === 'twin-buns' ? 3 : 1); i++) add(parent, strands);
  add(helmet, shell);

  const setMounted = (mounted: boolean) => {
    helmet.visible = mounted;
    tuckedHair.visible = mounted;
    fullHair.visible = !mounted;
  };
  setMounted(true);
  return {
    group,
    helmet,
    fullHair,
    tuckedHair,
    setMounted,
    dispose() {
      shapes.release();
      strands.dispose();
      shell.dispose();
      group.clear();
    },
  };
}
