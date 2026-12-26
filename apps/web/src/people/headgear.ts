import { characterColorHex } from '@phuot/shared';
import type { CharacterLook } from '@phuot/shared';
import { Group, Mesh } from 'three';
import type { BufferGeometry, Material } from 'three';
import { relativeTo, Sculpt } from '../look/shapes';
import { ToonMaterial } from '../look/toon';
import { addBrows, addBun, addEars, addHair, addHelmet, assertHair } from './head';
import { SIDES } from './skeleton';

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
  const geometries: BufferGeometry[] = [];
  const add = (parent: Group, geometry: BufferGeometry, material: Material) => {
    const mesh = new Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = true;
    geometries.push(geometry);
    parent.add(mesh);
  };
  const closed = look.helmetId !== 'half';
  for (const [parent, tucked] of [
    [fullHair, false],
    [tuckedHair, true],
  ] as const) {
    const hair = new Sculpt();
    addHair(hair, look, tucked);
    if (!tucked) {
      addEars(hair);
      addBrows(hair, look.gender === 'female');
    }
    add(parent, hair.build(), strands);
    if (look.hairId === 'twin-buns')
      for (const side of SIDES) {
        const bun = new Sculpt();
        addBun(bun, side, tucked, tucked && closed);
        add(parent, bun.build(), strands);
      }
  }
  const cap = new Sculpt();
  addHelmet(cap, look, color);
  add(helmet, relativeTo(cap.build(), color), shell);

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
      for (const geometry of geometries) geometry.dispose();
      strands.dispose();
      shell.dispose();
      group.clear();
    },
  };
}
