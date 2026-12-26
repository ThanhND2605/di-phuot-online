import type { VehicleKind } from '@phuot/shared';
import type { BufferGeometry } from 'three';
import { face, Sculpture, type Triple } from './traffic-shapes';
import { JOINT, TINT } from './life-rig';

// Colours of RiderModel and the houses, so the traffic belongs to the same toy box.
const white = '#ffffff';
const ink = '#303a50';
const rubber = '#3a4256';
const metal = '#b9d4df';
const cream = '#fff7df';
const lamp = '#fff1b8';
const coral = '#ff795e';
const skin = '#ffd4ac';
const hair = '#3a3034';
const glass = '#9ccbd8';
const cabin = '#56657c';
const wood = '#c79a5f';
const woodDark = '#94693f';
const corn = '#ffd25e';
const leaf = '#86ab5c';
const paint = { color: white, tint: TINT.cloth } as const;
const trim = { color: white, tint: TINT.accent } as const;
const SIDES = [-1, 1] as const;

/** Rolls with the distance driven: wheels borrow the joint that swings a leg. */
function wheel(s: Sculpture, at: Triple, radiusM: number, widthM: number) {
  const [x, y, z] = at;
  const flat: Triple = [0, 0, Math.PI / 2];
  s.on(JOINT.legA, at);
  s.tube(at, radiusM, radiusM, widthM, 12, { color: rubber, rotation: flat });
  s.tube(at, radiusM * 0.58, radiusM * 0.58, widthM + 0.02, 8, { color: metal, rotation: flat });
  // Without a pattern nobody could see the hub turn.
  s.box([x, y, z], [widthM + 0.04, radiusM * 0.95, radiusM * 0.2], { color: cream });
  s.on(JOINT.body);
}

function motorbike(): BufferGeometry {
  const s = new Sculpture();
  for (const z of [-0.63, 0.63]) wheel(s, [0, 0.33, z], 0.33, 0.15);
  s.box([0, 0.62, 0.05], [0.28, 0.34, 0.8], { color: ink });
  s.small([0, 0.84, 0.38], [0.21, 0.17, 0.52], trim);
  // The upright leg shield of every small bike in the highlands.
  s.box([0, 0.78, -0.36], [0.5, 0.58, 0.1], { ...trim, rotation: [-0.25, 0, 0] });
  s.box([0, 0.97, 0.26], [0.32, 0.1, 0.72], { color: ink });
  s.box([0, 0.72, -0.58], [0.2, 0.62, 0.1], { color: metal, rotation: [-0.2, 0, 0] });
  s.box([0, 0.69, -0.65], [0.2, 0.07, 0.48], trim);
  s.box([0, 0.7, 0.76], [0.2, 0.07, 0.34], { ...trim, rotation: [0.3, 0, 0] });
  s.round([0, 1.1, -0.55], [0.2, 0.17, 0.17], trim);
  s.box([0, 1.2, -0.48], [0.74, 0.07, 0.08], { color: ink });
  s.small([0, 1.1, -0.7], [0.12, 0.11, 0.06], { color: lamp });
  s.box([0, 0.86, 0.9], [0.2, 0.09, 0.06], { color: coral });
  s.box([0, 0.68, 0.94], [0.22, 0.14, 0.03], { color: cream });
  s.tube([0.19, 0.42, 0.52], 0.06, 0.05, 0.62, 6, {
    color: metal,
    rotation: [Math.PI / 2 - 0.12, 0, 0],
  });
  for (const side of SIDES) {
    s.box([side * 0.3, 1.32, -0.46], [0.025, 0.2, 0.025], { color: ink });
    s.box([side * 0.32, 1.43, -0.45], [0.13, 0.09, 0.03], { color: metal });
  }

  s.round([0, 1.32, 0.12], [0.27, 0.38, 0.22], paint);
  s.box([0, 1.06, 0.12], [0.42, 0.16, 0.34], { color: '#4c5262' });
  s.box([0, 1.36, -0.095], [0.06, 0.42, 0.03], { color: cream });
  for (const side of SIDES) {
    s.box([side * 0.24, 0.98, -0.08], [0.18, 0.19, 0.44], {
      color: '#4c5262',
      rotation: [0.15, 0, 0],
    });
    s.box([side * 0.25, 0.72, -0.22], [0.16, 0.46, 0.17], { color: '#4c5262' });
    s.box([side * 0.26, 0.5, -0.27], [0.17, 0.11, 0.3], { color: '#6d5a48' });
    s.box([side * 0.29, 1.38, -0.18], [0.15, 0.16, 0.6], { ...paint, rotation: [0.33, 0, 0] });
    s.box([side * 0.31, 1.24, -0.48], [0.13, 0.13, 0.13], { color: skin });
  }
  face(s, 1.87, 0.02, 0.98);
  s.small([0, 1.86, 0.12], [0.34, 0.34, 0.3], { color: hair });
  s.cap([0, 1.94, 0.05], [0.375, 0.36, 0.37], trim);
  s.tube([0, 1.94, 0.05], 0.38, 0.38, 0.05, 10, { color: cream });
  s.box([0, 1.98, -0.32], [0.4, 0.05, 0.16], { ...trim, rotation: [0.2, 0, 0] });

  // What people really carry home on the back seat.
  for (const side of SIDES) {
    s.tube([side * 0.25, 0.92, 0.62], 0.145, 0.1, 0.42, 8, { color: wood, option: 1 });
    s.tube([side * 0.25, 1.12, 0.62], 0.15, 0.15, 0.05, 6, { color: woodDark, option: 1 });
    s.small([side * 0.25, 1.16, 0.62], [0.13, 0.14, 0.13], {
      color: side < 0 ? leaf : corn,
      option: 1,
    });
  }
  s.box([0, 1.14, 0.62], [0.56, 0.05, 0.07], { color: woodDark, option: 1 });
  s.small([0, 1.14, 0.66], [0.39, 0.17, 0.27], { color: '#f0dcb8', option: 2 });
  s.small([0, 1.38, 0.64], [0.35, 0.15, 0.25], { color: '#e6cda6', option: 2 });
  s.box([0, 1.25, 0.65], [0.05, 0.54, 0.47], { color: coral, option: 2 });
  s.tube([0, 1.35, 0.46], 0.2, 0.13, 0.52, 8, { color: wood, option: 3 });
  s.tube([0, 1.6, 0.46], 0.21, 0.21, 0.05, 8, { color: woodDark, option: 3 });
  s.small([0, 1.64, 0.46], [0.17, 0.14, 0.17], { color: leaf, option: 3 });
  return s.finish();
}

/** A driver behind an open windscreen: glass would hide the friendliest part of the lorry. */
function driver(s: Sculpture, x: number, y: number, z: number) {
  s.small([x, y - 0.46, z + 0.06], [0.28, 0.3, 0.22], { color: '#4d8fb8' });
  s.box([x, y - 0.42, z - 0.36], [0.5, 0.07, 0.07], { color: ink });
  for (const side of SIDES)
    s.box([x + side * 0.19, y - 0.38, z - 0.36], [0.12, 0.12, 0.12], { color: skin });
  s.round([x, y + 0.03, z], [0.29, 0.3, 0.27], { color: skin });
  s.cap([x, y + 0.11, z + 0.05], [0.32, 0.27, 0.3], { color: hair });
  for (const side of SIDES)
    s.box([x + side * 0.1, y + 0.02, z - 0.25], [0.05, 0.08, 0.03], { color: ink });
}

function lorryNose(s: Sculpture, halfWidthM: number, z: number) {
  s.box([0, 1.12, z - 0.01], [halfWidthM * 1.05, 0.34, 0.08], { color: ink });
  for (const y of [1.04, 1.19]) s.box([0, y, z - 0.03], [halfWidthM, 0.05, 0.08], { color: metal });
  s.box([0, 0.66, z], [halfWidthM * 1.92, 0.24, 0.14], { color: cream });
  s.box([0, 0.66, z - 0.05], [0.5, 0.15, 0.06], { color: corn });
  for (const side of SIDES) {
    const x = side * halfWidthM * 0.76;
    const facing: Triple = [Math.PI / 2, 0, 0];
    s.tube([x, 1.12, z], 0.22, 0.22, 0.08, 8, { color: metal, rotation: facing });
    s.tube([x, 1.12, z - 0.03], 0.16, 0.16, 0.08, 8, { color: lamp, rotation: facing });
  }
}

function truck(): BufferGeometry {
  const s = new Sculpture();
  for (const side of SIDES)
    for (const z of [-2.1, 1.85]) wheel(s, [side * 0.87, 0.48, z], 0.48, 0.36);
  s.box([0, 0.72, 0.35], [0.9, 0.22, 5.3], { color: ink });
  s.tube([-0.72, 0.68, 0.1], 0.22, 0.22, 0.9, 8, {
    color: metal,
    rotation: [Math.PI / 2, 0, 0],
  });

  s.box([0, 1.2, -2.27], [2.08, 0.8, 1.66], paint);
  s.box([0, 1.56, -2.27], [2.12, 0.1, 1.7], trim);
  for (const side of SIDES) s.box([side * 0.86, 0.93, -2.1], [0.42, 0.28, 1.2], { color: rubber });
  s.box([0, 2.1, -1.52], [2.04, 1, 0.14], { color: cabin });
  s.box([0, 2.62, -2.27], [2.12, 0.16, 1.7], paint);
  s.box([0, 2.74, -2.25], [1.8, 0.12, 1.36], paint);
  for (const side of SIDES) {
    s.box([side * 0.97, 2.08, -3.03], [0.12, 1, 0.12], { ...paint, rotation: [0.03, 0, 0] });
    s.box([side * 0.97, 2.08, -1.6], [0.13, 1, 0.28], paint);
    s.box([side * 1.055, 1.98, -3.02], [0.08, 0.34, 0.12], { color: ink });
    s.box([side * 1.03, 1.28, -1.75], [0.05, 0.05, 0.2], { color: metal });
  }
  s.box([0, 2.5, -3.09], [2.06, 0.18, 0.12], trim);
  driver(s, -0.45, 2.06, -2.2);
  lorryNose(s, 1.06, -3.08);

  s.box([0, 0.98, 0.87], [2.12, 0.14, 4.46], { color: woodDark });
  for (const y of [1.2, 1.48, 1.76]) {
    for (const side of SIDES) s.box([side * 1.05, y, 0.87], [0.05, 0.18, 4.36], trim);
    for (const z of [-1.3, 3.04]) s.box([0, y, z], [2.02, 0.18, 0.06], trim);
  }
  for (const side of SIDES) {
    for (const z of [-1.3, 0.15, 1.6, 3.04])
      s.box([side * 1.045, 1.45, z], [0.1, 0.92, 0.12], { color: woodDark });
    s.box([side * 0.85, 0.8, 3.08], [0.3, 0.15, 0.08], { color: coral });
  }
  s.box([0, 0.78, 3.08], [0.5, 0.16, 0.05], { color: corn });

  // Corn sacks from the terraces.
  for (const [i, z] of [-0.7, 0.32, 1.34, 2.36].entries()) {
    for (const side of SIDES)
      s.small([side * 0.5, 1.5, z], [0.53, 0.48, 0.56], {
        color: (i + (side > 0 ? 1 : 0)) % 2 ? '#f0dcb8' : '#e2c394',
        option: 1,
      });
  }
  for (const z of [-0.2, 0.85, 1.85])
    s.small([0, 2.02, z], [0.6, 0.38, 0.52], { color: '#f7e8c8', option: 1 });
  // Fresh bamboo, a little longer than tidy.
  for (const [x, y, tone] of [
    [-0.72, 1.3, leaf],
    [0.72, 1.3, '#a9c47a'],
    [-0.48, 1.62, '#a9c47a'],
    [0, 1.62, leaf],
    [0.48, 1.62, '#9dbb6a'],
    [-0.24, 2.0, leaf],
    [0.24, 2.0, '#a9c47a'],
  ] as const)
    s.tube([x, y, 0.85], 0.21, 0.23, 4.25, 6, {
      color: tone,
      option: 2,
      rotation: [Math.PI / 2, 0, 0],
    });
  for (const z of [-0.4, 2.1]) s.box([0, 1.72, z], [1.9, 1, 0.08], { color: coral, option: 2 });
  // The canvas hood over the bows.
  s.box([0, 2.02, 0.87], [2.04, 0.62, 4.36], { color: '#7d9c8c', option: 3 });
  s.box([0, 2.42, 0.87], [1.72, 0.26, 4.36], { color: '#8aab99', option: 3 });
  for (const z of [-0.6, 0.87, 2.34])
    s.box([0, 2.06, z], [2.08, 0.66, 0.08], { color: '#6b8a7a', option: 3 });
  s.box([0, 1.98, 3.045], [1.2, 0.72, 0.04], { color: cabin, option: 3 });
  return s.finish();
}

function coach(): BufferGeometry {
  const s = new Sculpture();
  for (const side of SIDES)
    for (const z of [-2.65, 2.55]) wheel(s, [side * 0.98, 0.5, z], 0.5, 0.36);
  s.box([0, 0.62, 0], [2.1, 0.3, 8.5], { color: ink });
  s.box([0, 1.18, 0], [2.32, 0.86, 8.86], paint);
  s.box([0, 1.43, 0], [2.36, 0.2, 8.9], trim);
  s.box([0, 1.12, 0.02], [2.36, 0.07, 8.9], { color: cream });
  for (const side of SIDES)
    for (const z of [-2.65, 2.55])
      s.box([side * 0.99, 0.86, z], [0.4, 0.34, 1.22], { color: rubber });
  // Windows as one band; the driver's end stays open like the lorry's.
  s.box([0, 2.05, 0.5], [2.24, 0.92, 7.8], { color: glass });
  s.box([0, 2.05, -3.42], [2.2, 0.92, 0.06], { color: cabin });
  for (const side of SIDES) {
    for (const z of [-3.3, -1.9, -0.5, 0.9, 2.3, 4.3])
      s.box([side * 1.1, 2.05, z], [0.12, 0.92, z > 4 ? 0.3 : 0.14], paint);
    s.box([side * 1.08, 2.05, -4.3], [0.13, 0.94, 0.14], paint);
    s.box([side * 1.145, 1.95, -4.36], [0.08, 0.42, 0.13], { color: ink });
    // Travellers leaning on the glass.
    for (const [z, tone] of [
      [-1.2, hair],
      [1.6, side < 0 ? coral : hair],
    ] as const) {
      s.small([side * 1.11, 1.96, z], [0.07, 0.25, 0.23], { color: skin });
      s.small([side * 1.115, 2.12, z + 0.03], [0.075, 0.17, 0.27], { color: tone });
    }
  }
  s.box([0, 2.05, 4.38], [2.2, 0.9, 0.08], paint);
  s.box([0, 2.1, 4.42], [1.6, 0.6, 0.06], { color: glass });
  s.box([0, 2.63, 0], [2.32, 0.28, 8.86], paint);
  s.box([0, 2.81, 0], [1.98, 0.12, 8.4], paint);
  s.box([0, 2.62, -4.42], [1.5, 0.24, 0.1], { color: cream });
  s.box([0, 2.62, -4.44], [1.2, 0.08, 0.1], trim);
  s.box([1.17, 1.7, -3.75], [0.04, 1.56, 0.72], { color: cabin });
  driver(s, -0.55, 2.04, -3.75);
  lorryNose(s, 1.14, -4.4);
  for (const side of SIDES) s.box([side * 0.95, 1.12, 4.44], [0.28, 0.3, 0.08], { color: coral });
  s.box([0, 0.78, 4.42], [0.5, 0.16, 0.06], { color: corn });

  // Roof luggage: every trip home is also a delivery.
  for (const side of SIDES) s.box([side * 0.9, 2.98, 0.6], [0.05, 0.06, 5.6], { color: metal });
  for (const z of [-2.1, 0.6, 3.3]) s.box([0, 2.94, z], [1.84, 0.06, 0.06], { color: metal });
  s.box([0, 3.16, -0.6], [1.5, 0.44, 1.7], { ...trim, option: 1 });
  s.box([0, 3.17, -0.6], [1.54, 0.46, 0.08], { color: cream, option: 1 });
  s.small([0.1, 3.1, 1.3], [0.64, 0.3, 0.6], { color: '#e2c394', option: 1 });
  s.box([-0.3, 3.06, 2.5], [0.9, 0.3, 0.7], { color: wood, option: 1 });
  for (const [x, z] of [
    [-0.45, -1.2],
    [0.4, -0.9],
    [-0.2, 0.1],
  ] as const) {
    s.tube([x, 3.12, z], 0.34, 0.24, 0.42, 8, { color: wood, option: 2 });
    s.small([x, 3.34, z], [0.3, 0.16, 0.3], { color: leaf, option: 2 });
  }
  s.tube([0, 3.12, 1.7], 0.26, 0.26, 1.6, 10, {
    color: '#f2a0b0',
    option: 2,
    rotation: [0, 0, Math.PI / 2],
  });
  s.box([0, 3.0, 0.9], [1.3, 0.2, 1.5], { color: cream, option: 3 });
  s.box([0, 3.11, 0.9], [0.9, 0.06, 1.0], { color: metal, option: 3 });
  return s.finish();
}

interface VehicleModelSpec {
  build(): BufferGeometry;
  wheelRadiusM: number;
  /** Distances from the centre to the axles, forward positive. */
  frontAxleM: number;
  rearAxleM: number;
  heightM: number;
  /** Radius of the sphere round the whole vehicle, for culling. */
  reachM: number;
  /** Lamp centres in model space, forward is -z; each entry stands for both sides when x > 0. */
  headlight: Triple;
  tailLight: Triple;
  leans: boolean;
  paints: readonly string[];
  trims: readonly string[];
}

export const vehicleModels: Record<VehicleKind, VehicleModelSpec> = {
  motorbike: {
    build: motorbike,
    wheelRadiusM: 0.33,
    frontAxleM: 0.63,
    rearAxleM: -0.63,
    heightM: 2.3,
    reachM: 1.6,
    headlight: [0, 1.1, -0.78],
    tailLight: [0, 0.86, 0.96],
    leans: true,
    // Jacket, then bike and helmet.
    paints: ['#58658d', '#e8705c', '#6fa869', '#f0b64f', '#92566b', '#4d8fb8'],
    trims: ['#e2574c', '#3f8fb0', '#4fa98f', '#46548a', '#ffb84d'],
  },
  truck: {
    build: truck,
    wheelRadiusM: 0.48,
    frontAxleM: 2.1,
    rearAxleM: -1.85,
    heightM: 2.8,
    reachM: 3.8,
    headlight: [0.81, 1.12, -3.2],
    tailLight: [0.85, 0.8, 3.16],
    leans: false,
    paints: ['#4f93c9', '#5fae7b', '#e8705c', '#f0c052'],
    trims: ['#fff0cf', '#79c7bf', '#e2574c', '#c9d9e6'],
  },
  coach: {
    build: coach,
    wheelRadiusM: 0.5,
    frontAxleM: 2.65,
    rearAxleM: -2.55,
    heightM: 3.4,
    reachM: 5,
    headlight: [0.87, 1.12, -4.5],
    tailLight: [0.95, 1.12, 4.52],
    leans: false,
    paints: ['#fff4dc', '#f6d27a', '#a9d8d2', '#f3b9a4'],
    trims: ['#e2574c', '#3f8fb0', '#4fa98f'],
  },
};
