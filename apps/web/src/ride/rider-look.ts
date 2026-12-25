import { characterColorHex, HAIR_STYLES, type CharacterLook } from '@phuot/shared';
import { BoxGeometry, Group, Mesh, SphereGeometry } from 'three';
import { ToonMaterial } from '../look/toon';

/** Local origin is the head centre; ownership stays here so walkers can reuse this safely. */
export function createRiderHead(look: CharacterLook) {
  if (!HAIR_STYLES[look.gender].some((id) => id === look.hairId)) {
    throw new RangeError('Hair style must match gender');
  }
  const group = new Group();
  const helmet = new Group();
  helmet.name = 'helmet';
  const fullHair = new Group();
  fullHair.name = `hair-full-${look.hairId}`;
  const tuckedHair = new Group();
  tuckedHair.name = `hair-tucked-${look.hairId}`;
  group.add(fullHair, tuckedHair, helmet);
  const ball = new SphereGeometry(1, 12, 8);
  const box = new BoxGeometry();
  const cap = new SphereGeometry(1, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2);
  const materials = [
    '#ffd4ac',
    '#493847',
    characterColorHex(look.helmetColor),
    '#fff7df',
    '#303a50',
    '#f09da9',
  ].map((color) => new ToonMaterial({ color }));
  const add = (
    parent: Group,
    shape: typeof ball | typeof box,
    color: number,
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
  ) => {
    const mesh = new Mesh(shape, materials[color]!);
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  };
  add(group, ball, 0, 0, 0, 0, 0.37, 0.38, 0.35);
  for (const side of [-1, 1]) {
    add(group, ball, 4, side * 0.13, -0.1, -0.325, 0.035, 0.045, 0.025);
    if (look.gender === 'female')
      add(group, ball, 5, side * 0.23, -0.2, -0.275, 0.065, 0.035, 0.025);
  }
  add(helmet, cap, 2, 0, 0.05, 0, 0.43, 0.43, 0.41);
  if (look.helmetId !== 'half') {
    // Rear shell ends behind the ears, leaving an open face and a clear exit below the nape.
    add(helmet, ball, 2, 0, -0.02, 0.25, 0.37, 0.24, 0.17);
    for (const side of [-1, 1]) add(helmet, ball, 2, side * 0.34, -0.03, 0.08, 0.09, 0.23, 0.29);
  }
  add(helmet, box, 3, 0, 0.075, -0.36, 0.78, 0.045, 0.2);
  if (look.helmetId === 'adventure') {
    add(helmet, box, 2, 0, 0.18, -0.43, 0.83, 0.07, 0.38);
    add(helmet, box, 4, 0, 0.02, -0.368, 0.65, 0.19, 0.08);
    for (const side of [-1, 1]) add(helmet, box, 3, side * 0.16, 0.02, -0.415, 0.24, 0.12, 0.035);
  }
  // Crew follows the scalp closely; other cuts need volume to read at thumbnail scale.
  if (look.hairId === 'crew') add(fullHair, cap, 1, 0, 0.01, 0, 0.375, 0.38, 0.355);
  else add(fullHair, cap, 1, 0, 0.04, 0, 0.395, 0.39, 0.375);
  // Only the selected style is built twice. Tucked locks start below the shell, never at its crown.
  for (const [parent, tucked] of [
    [fullHair, false],
    [tuckedHair, true],
  ] as const) {
    const y = tucked ? 0.005 : 0.25;
    switch (look.hairId) {
      case 'crew':
        if (tucked) add(parent, box, 1, 0, y, -0.325, 0.48, 0.06, 0.06);
        break;
      case 'side-part':
        if (tucked) {
          // A low, asymmetric fringe stays below the shell's equator, including half helmets.
          add(parent, ball, 1, -0.12, -0.015, -0.325, 0.19, 0.035, 0.055).rotation.z = 0.12;
        } else {
          // Two unequal banks and an exposed scalp strip make the off-centre part legible
          // from both the front and three-quarter views without extra geometry allocations.
          add(parent, cap, 0, 0.135, 0.045, 0, 0.025, 0.375, 0.367);
          add(parent, ball, 1, -0.16, 0.3, -0.12, 0.27, 0.19, 0.29).rotation.z = 0.22;
          add(parent, ball, 1, 0.28, 0.2, -0.1, 0.105, 0.2, 0.27);
          add(parent, ball, 1, -0.12, 0.14, -0.32, 0.25, 0.105, 0.085).rotation.z = 0.38;
        }
        break;
      case 'spiky':
        for (const side of [-1, 0, 1])
          add(
            parent,
            box,
            1,
            side * 0.16,
            tucked ? y : 0.39,
            tucked ? -0.32 : -0.1,
            0.1,
            tucked ? 0.07 : 0.24,
            0.09,
          ).rotation.z = side * -0.3;
        break;
      case 'curly':
        for (const side of [-1, 0, 1])
          add(
            parent,
            ball,
            1,
            side * 0.17,
            tucked ? y : 0.34,
            tucked ? -0.32 : -0.17,
            0.13,
            tucked ? 0.045 : 0.15,
            0.09,
          );
        break;
      case 'bob':
        for (const side of [-1, 1])
          add(
            parent,
            ball,
            1,
            side * 0.29,
            tucked ? -0.38 : -0.08,
            0.07,
            0.12,
            tucked ? 0.11 : 0.35,
            0.28,
          );
        break;
      case 'ponytail':
        add(parent, ball, 1, 0, tucked ? -0.58 : -0.12, 0.39, 0.16, 0.33, 0.16).rotation.x = -0.3;
        add(parent, ball, 3, 0, tucked ? -0.29 : 0.08, 0.36, 0.12, 0.045, 0.12);
        break;
      case 'long':
        add(parent, ball, 1, 0, tucked ? -0.49 : -0.18, 0.28, 0.32, tucked ? 0.22 : 0.49, 0.17);
        break;
      case 'twin-buns':
        for (const side of [-1, 1])
          add(
            parent,
            ball,
            1,
            side * (tucked ? 0.3 : 0.35),
            tucked ? -0.43 : 0.25,
            0.22,
            0.16,
            0.16,
            0.16,
          );
        break;
    }
  }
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
      for (const geometry of [ball, box, cap]) geometry.dispose();
      for (const material of materials) material.dispose();
      group.clear();
    },
  };
}
