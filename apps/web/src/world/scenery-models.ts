import type { SceneryKind, ScenerySpawn, SeasonParams } from '@phuot/shared';
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  OctahedronGeometry,
  PlaneGeometry,
} from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { patchShader, ToonMaterial } from '../look/toon';
import type { ShaderPatch } from '../look/toon';
import { ridgeBeam, tileRoof, VILLAGE, WINDOW_GLOW } from '../look/village';

export const sceneryKinds: readonly SceneryKind[] = ['karst', 'terrace', 'corn', 'house', 'tree'];

export const sceneryModels = [...sceneryKinds, 'spire', 'shrub'] as const;
export type SceneryModel = (typeof sceneryModels)[number];
export interface SceneryPiece {
  model: SceneryModel;
  x: number;
  z: number;
  rotation: number;
  sx: number;
  sy: number;
  sz: number;
}

// Coordinate hashing also makes revisiting a block independent of loading order.
export function expandScenerySpawn(spawn: ScenerySpawn): SceneryPiece[] {
  let hash =
    Math.imul(Math.round(spawn.x * 100), 73856093) ^ Math.imul(Math.round(spawn.z * 100), 19349663);
  const random = () => {
    hash = Math.imul(hash ^ (hash >>> 16), 0x45d9f3b);
    hash = Math.imul(hash ^ (hash >>> 16), 0x45d9f3b);
    return ((hash ^ (hash >>> 16)) >>> 0) / 4294967296;
  };
  const count =
    spawn.kind === 'karst'
      ? 6 + Math.floor(random() * 7)
      : spawn.kind === 'tree'
        ? 2 + Math.floor(random() * 3)
        : 1;
  return Array.from({ length: count }, (_, i) => {
    const angle = random() * Math.PI * 2;
    const radius = count === 1 ? 0 : Math.sqrt(random()) * (spawn.kind === 'karst' ? 11 : 5);
    const model =
      spawn.kind === 'karst' && i < 2
        ? 'spire'
        : spawn.kind === 'tree' && random() < 0.45
          ? 'shrub'
          : spawn.kind;
    const size =
      spawn.kind === 'karst' ? 0.85 + random() * 1.65 : spawn.scale * (0.7 + random() * 0.4);
    return {
      model,
      x: spawn.x + Math.sin(angle) * radius,
      z: spawn.z + Math.cos(angle) * radius,
      rotation: count === 1 ? Math.PI - spawn.rotY : random() * Math.PI * 2,
      sx: spawn.kind === 'terrace' ? 1 : size,
      sy: model === 'spire' ? 3 + random() * 3 : spawn.kind === 'terrace' ? 1 : size,
      sz: spawn.kind === 'terrace' ? 1 : size * (count === 1 ? 1 : 0.7 + random() * 0.5),
    };
  });
}

/** Only the crowns of whole trees blossom; shrubs, trunks and rocks never use this shader. */
function blossomPatch(color: string): ShaderPatch {
  return {
    key: 'blossom',
    apply(shader) {
      shader.uniforms.blossom = { value: new Color(color) };
      shader.vertexShader =
        'uniform vec3 blossom;\nattribute float blossomStyle;\nattribute float canopyMask;\n' +
        patchShader(
          shader.vertexShader,
          '#include <color_vertex>',
          `
#include <color_vertex>
#ifdef USE_INSTANCING
float flowerHash = blossomStyle / 10.0;
if (canopyMask > 0.5 && flowerHash < 0.55) vColor.rgb = mix(blossom, vec3(0.95,0.92,0.88), step(0.32, flowerHash));
#endif
`,
        );
    },
  };
}

/** Bends the straight treads of a terrace along the height lines of the ground under it. */
function contourPatch(water: boolean): ShaderPatch {
  return {
    key: water ? 'terrace-water' : 'terrace',
    apply(shader) {
      shader.vertexShader =
        `
attribute vec3 terrain0;
attribute vec3 terrain1;
attribute vec3 terrain2;
float terrainHeight(vec2 p) {
  vec2 t = clamp((p + 16.0) / 16.0, 0.0, 2.0);
  vec3 rows = t.x <= 1.0 ? mix(vec3(terrain0.x, terrain1.x, terrain2.x), vec3(terrain0.y, terrain1.y, terrain2.y), t.x) : mix(vec3(terrain0.y, terrain1.y, terrain2.y), vec3(terrain0.z, terrain1.z, terrain2.z), t.x - 1.0);
  return t.y <= 1.0 ? mix(rows.x, rows.y, t.y) : mix(rows.y, rows.z, t.y - 1.0);
}
` +
        patchShader(
          shader.vertexShader,
          '#include <begin_vertex>',
          `
#include <begin_vertex>
float referenceZ = -position.y;
float level = terrainHeight(vec2(0.0, referenceZ));
float contourZ = referenceZ;
for (int iteration = 0; iteration < 3; iteration++) {
  float grade = (terrainHeight(vec2(position.x, contourZ + 0.5)) - terrainHeight(vec2(position.x, contourZ - 0.5)));
  if (abs(grade) > 0.03) contourZ = clamp(contourZ - (terrainHeight(vec2(position.x, contourZ)) - level) / grade, -17.0, 17.0);
}
transformed.z += contourZ - referenceZ;
transformed.y = level + 0.06;
`,
        );
      // Flooded treads mirror the pale sky the flatter one looks along them.
      if (water)
        shader.fragmentShader = patchShader(
          shader.fragmentShader,
          '#include <aomap_fragment>',
          `#include <aomap_fragment>
	float sheen = pow( 1.0 - abs( dot( normal, normalize( vViewPosition ) ) ), 2.0 );
	reflectedLight.indirectDiffuse += vec3( 0.52, 0.6, 0.66 ) * sheen * ( 1.0 - 0.7 * uNight );`,
        );
    },
  };
}

type AddPart = (
  geometry: BufferGeometry,
  color: string,
  options?: { canopy?: boolean; glow?: number },
) => void;

/** Same places on every machine and in every session. */
const jitter = (seed: number) => {
  const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return value - Math.floor(value);
};
const shape = (vertices: number[]) => {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(vertices), 3));
  geometry.computeVertexNormals();
  return geometry;
};

/** Three skirts with a wavy hem; the lowest is closed because it is seen from downhill. */
function buildPine(add: AddPart, canopy?: string) {
  add(new CylinderGeometry(0.36, 0.52, 4.6, 4, 1, true).translate(0, 0.3, 0), VILLAGE.bark);
  const green = new Color(canopy ?? VILLAGE.pine).lerp(new Color(VILLAGE.pine), 0.55);
  for (const [i, [y, radius, height]] of (
    [
      [2.1, 3.3, 4.4],
      [4.6, 2.6, 4],
      [7, 1.8, 3.7],
    ] as const
  ).entries()) {
    const skirt = new ConeGeometry(radius, height, 8, 1, i > 0);
    const p = skirt.getAttribute('position');
    for (let v = 0; v < p.count; v++) {
      if (p.getY(v) > 0) continue;
      const angle = Math.atan2(p.getZ(v), p.getX(v));
      const wave = 1 + 0.11 * Math.sin(angle * 4 + i);
      p.setXYZ(v, p.getX(v) * wave, p.getY(v) - (wave - 1) * 1.6, p.getZ(v) * wave);
    }
    skirt.rotateY(i * 0.7).translate(0, y + height / 2, 0);
    add(
      skirt,
      `#${green
        .clone()
        .multiplyScalar(1 + i * 0.045)
        .getHexString()}`,
      { canopy: true },
    );
  }
}

/** Two rounded crowns on a short trunk. */
function buildShrub(add: AddPart, canopy?: string) {
  const green = new Color(canopy ?? '#5F9A54').lerp(new Color('#5F9A54'), 0.6);
  add(new CylinderGeometry(0.17, 0.3, 2.8, 3, 1, true).translate(0, 0.4, 0), VILLAGE.bark);
  for (const [x, y, z, r, share] of [
    [0, 2.05, 0, 1.08, 1],
    [0.52, 2.75, 0.3, 0.72, 1.1],
  ] as const) {
    const crown = new IcosahedronGeometry(r, 0);
    crown
      .scale(1, 1.12, 1)
      .rotateY(x + 0.4)
      .translate(x, y, z);
    add(crown, `#${green.clone().multiplyScalar(share).getHexString()}`);
  }
}

/** Grey-violet limestone, lighter on top, with grass creeping up its foot. */
function buildKarst(add: AddPart) {
  // Thousands of these cover the slopes, so every face counts.
  const rock = new IcosahedronGeometry(1, 0).rotateZ(0.35);
  const p = rock.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const warp =
      0.86 + 0.3 * Math.abs(Math.sin(x * 3.1 + y * 4.7) * Math.cos(z * 3.9 + y)) - 0.12 * y * y;
    p.setXYZ(i, x * warp, y * (y > 0 ? 1.8 : 3), z * warp);
  }
  const { count } = p;
  for (const [top, color] of [
    [true, VILLAGE.rockLight],
    [false, VILLAGE.rock],
  ] as const) {
    const faces: number[] = [];
    for (let i = 0; i < count; i += 3) {
      const high = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3 > 0.7;
      if (high !== top) continue;
      for (let v = i; v < i + 3; v++) faces.push(p.getX(v), p.getY(v), p.getZ(v));
    }
    add(shape(faces), color);
  }
  rock.dispose();
}

function buildSpire(add: AddPart) {
  const rock = new ConeGeometry(1, 1.2, 6, 2, true);
  const p = rock.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const out = Math.abs(y) < 0.1 ? 1.28 : 1;
    p.setXYZ(i, p.getX(i) * out + y * 0.3, y < -0.1 ? -0.65 : y + 0.4, p.getZ(i) * out);
  }
  add(rock, VILLAGE.rock);
  add(new ConeGeometry(1.15, 1.2, 6, 1, true).translate(0, -0.6, 0), '#7E9A56');
}

/** Knee-high rows covered in blossom, with lighter and darker heads standing out. */
function buildFlowerBed(add: AddPart, colors: readonly string[]) {
  const rows = 6;
  const halfM = 5.6 / rows / 2;
  const [side, foot, shoulder, top] = [3.4, 0.06, 0.34, 0.56];
  const green: number[] = [];
  const petals: number[] = [];
  const strip = (into: number[], y0: number, z0: number, y1: number, z1: number) => {
    into.push(-side, y0, z0, side, y0, z0, side, y1, z1);
    into.push(-side, y0, z0, side, y1, z1, -side, y1, z1);
  };
  for (let row = 0; row < rows; row++) {
    const middle = ((row + 0.5) / rows - 0.5) * 5.6;
    strip(green, foot, middle + halfM, shoulder, middle + halfM * 0.62);
    strip(petals, shoulder, middle + halfM * 0.62, top, middle);
    strip(petals, top, middle, shoulder, middle - halfM * 0.62);
    strip(green, shoulder, middle - halfM * 0.62, foot, middle - halfM);
  }
  add(shape(green), '#6B9A4C');
  const main = new Color(colors[0]);
  add(shape(petals), `#${main.getHexString()}`);
  const heads = [
    colors[1] ?? `#${main.clone().multiplyScalar(0.78).getHexString()}`,
    colors[2] ?? `#${main.clone().lerp(new Color('#ffffff'), 0.55).getHexString()}`,
  ];
  const blossoms: [number[], number[]] = [[], []];
  for (let i = 0; i < 84; i++) {
    const row = i % rows;
    const across = (jitter(i + 200) - 0.5) * 1.3;
    const x = (jitter(i) - 0.5) * 6.3;
    const z = ((row + 0.5) / rows - 0.5) * 5.6 + across * halfM;
    const y = top - Math.abs(across) * 0.34 + jitter(i + 400) * 0.1;
    const radius = 0.13 + jitter(i + 600) * 0.1;
    const spin = jitter(i + 800) * 6;
    const corner = (k: number) => {
      const angle = spin + (k / 4) * Math.PI * 2;
      return [x + Math.sin(angle) * radius, y - 0.03, z + Math.cos(angle) * radius];
    };
    const into = blossoms[i % 2 ? 1 : 0];
    for (let k = 0; k < 4; k++) into.push(x, y + 0.12, z, ...corner(k), ...corner(k + 1));
  }
  add(shape(blossoms[0]), heads[0]!);
  add(shape(blossoms[1]), heads[1]!);
}

/** Tall plants with drooping leaves and a yellow cob each. */
function buildCorn(add: AddPart) {
  const leaves: [number[], number[]] = [[], []];
  const cobs: number[] = [];
  for (let i = 0; i < 12; i++) {
    const x = (i % 4) * 1.65 - 2.48 + (jitter(i) - 0.5) * 0.3;
    const z = Math.floor(i / 4) * 1.75 - 1.75 + (jitter(i + 50) - 0.5) * 0.3;
    const tall = 1.95 + jitter(i + 90) * 0.4;
    for (let leaf = 0; leaf < 4; leaf++) {
      const angle = jitter(i + 7) * 6 + (leaf / 4) * Math.PI * 2;
      const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
      const at = (out: number, across: number, y: number) => [
        x + sin * out + cos * across,
        y,
        z + cos * out - sin * across,
      ];
      const base = 0.35 + leaf * 0.3;
      const [a, b] = [at(0, -0.1, base), at(0, 0.1, base)];
      const [c, d] = [
        at(0.42, -0.12, tall * 0.72 + leaf * 0.1),
        at(0.42, 0.12, tall * 0.72 + leaf * 0.1),
      ];
      const tip = at(0.86, 0, tall * 0.5 + leaf * 0.12);
      const into = leaves[(i + leaf) % 2 ? 1 : 0];
      into.push(...a, ...b, ...d, ...a, ...d, ...c, ...c, ...d, ...tip);
      into.push(...b, ...a, ...d, ...d, ...a, ...c, ...d, ...c, ...tip);
    }
    const lean = jitter(i + 33) * 6;
    const foot = (k: number) => {
      const angle = lean + (k / 3) * Math.PI * 2;
      return [x + 0.14 + Math.sin(angle) * 0.1, tall * 0.5, z + Math.cos(angle) * 0.1];
    };
    for (let k = 0; k < 3; k++)
      cobs.push(...foot(k), ...foot(k + 1), x + 0.24, tall * 0.5 + 0.5, z);
  }
  add(shape(leaves[0]), '#6FA04C');
  add(shape(leaves[1]), '#8DB458');
  add(shape(cobs), VILLAGE.corn);
}

/** The earth house of the opening picture: slate roof, lit windows, corn drying under the eaves. */
function buildHouse(add: AddPart) {
  const box = (
    [w, h, d]: readonly [number, number, number],
    [x, y, z]: readonly [number, number, number],
    color: string,
    glow = 0,
  ) => add(new BoxGeometry(w, h, d).translate(x, y, z), color, { glow });
  box([7.3, 3.2, 5.5], [0, -1.3, 0.05], VILLAGE.stone);
  box([6.8, 3.2, 4.8], [0, 1.9, 0], VILLAGE.wall);
  box([6.86, 0.55, 4.86], [0, 0.57, 0], VILLAGE.wallLow);
  const roof = {
    halfWidthM: 4.1,
    halfDepthM: 3.3,
    ridgeM: 5.35,
    eaveM: 3.0,
    ribs: 6,
    sweepM: 0.24,
  };
  for (const x of [-3.4, 3.4]) {
    const out = Math.sign(x);
    const gable = [x, 3.5, 2.4 * out, x, 3.5, -2.4 * out, x, 5.15, 0];
    add(shape(gable), VILLAGE.wall);
  }
  const { slopes, ribs } = tileRoof({ ...roof, columns: 4, rows: 2 });
  add(slopes, VILLAGE.roof);
  add(ribs, VILLAGE.rib);
  add(ridgeBeam(roof, 0.17, { segments: 4, steps: 4 }), VILLAGE.rib);
  // Everything on the front stands proud of the wall as single faces.
  const face = (w: number, h: number, x: number, y: number, z: number, color: string, glow = 0) =>
    add(new PlaneGeometry(w, h).translate(x, y, z), color, { glow });
  box([1.8, 0.24, 0.8], [-0.7, 0.32, 2.75], VILLAGE.stoneLight);
  face(1.42, 2.3, -0.7, 1.5, 2.43, VILLAGE.frame);
  face(1.1, 2.05, -0.7, 1.42, 2.45, VILLAGE.door);
  for (const x of [-2.5, 1.75]) {
    face(1.2, 1.1, x, 1.95, 2.43, VILLAGE.frame);
    face(0.92, 0.82, x, 1.95, 2.45, VILLAGE.window, WINDOW_GLOW);
    for (const bar of [-0.23, 0, 0.23]) face(0.06, 0.82, x + bar, 1.95, 2.47, VILLAGE.frame);
  }
  for (let i = 0; i < 5; i++) {
    const cob = new OctahedronGeometry(0.17, 0).scale(0.75, 1.9, 0.75);
    add(
      cob.translate(0.45 + i * 0.45, 2.72 - (i % 2) * 0.1, 2.62),
      i % 2 ? VILLAGE.cornDark : VILLAGE.corn,
    );
  }
}

/** Models that are full of small parts and stand on every slope up to the horizon. */
export const FAR_SCENERY: ReadonlySet<SceneryModel> = new Set(['tree', 'shrub', 'house', 'corn']);

/** The same outline and colours in a tenth of the triangles, for pieces a few pixels high. */
function buildFar(add: AddPart, kind: SceneryModel, season?: SeasonParams) {
  const canopy = season?.palette.treeCanopy;
  if (kind === 'tree') {
    const green = new Color(canopy ?? VILLAGE.pine).lerp(new Color(VILLAGE.pine), 0.55);
    add(new CylinderGeometry(0.36, 0.52, 4.6, 3, 1, true).translate(0, 0.3, 0), VILLAGE.bark);
    for (const [y, radius, height, share] of [
      [1.9, 3.3, 5.7, 1],
      [5.5, 2.45, 5.2, 1.07],
    ] as const)
      add(
        new ConeGeometry(radius, height, 5, 1, true).rotateY(y).translate(0, y + height / 2, 0),
        `#${green.clone().multiplyScalar(share).getHexString()}`,
        { canopy: true },
      );
  } else if (kind === 'shrub') {
    const green = new Color(canopy ?? '#5F9A54').lerp(new Color('#5F9A54'), 0.6);
    const crown = new OctahedronGeometry(1, 0).scale(1.25, 1.75, 1.25).rotateY(0.4);
    add(crown.translate(0.12, 1.75, 0.08), `#${green.getHexString()}`);
  } else if (kind === 'house') {
    add(new BoxGeometry(7.3, 3.2, 5.5).translate(0, -1.3, 0.05), VILLAGE.stone);
    add(new BoxGeometry(6.8, 3.2, 4.8).translate(0, 1.9, 0), VILLAGE.wall);
    const [w, d, eave, ridge] = [4.1, 3.3, 3.02, 5.45];
    add(
      shape(
        [
          [-w, eave, d, w, eave, d, w, ridge, 0, -w, eave, d, w, ridge, 0, -w, ridge, 0],
          [w, eave, -d, -w, eave, -d, -w, ridge, 0, w, eave, -d, -w, ridge, 0, w, ridge, 0],
        ].flat(),
      ),
      VILLAGE.roof,
    );
    add(shape([3.4, 3.5, 2.4, 3.4, 3.5, -2.4, 3.4, 5.15, 0]), VILLAGE.wall);
    add(shape([-3.4, 3.5, -2.4, -3.4, 3.5, 2.4, -3.4, 5.15, 0]), VILLAGE.wall);
    add(new PlaneGeometry(1.2, 2.1).translate(-0.7, 1.45, 2.45), VILLAGE.door);
    for (const x of [-2.5, 1.75])
      add(new PlaneGeometry(1, 0.9).translate(x, 1.95, 2.45), VILLAGE.window, {
        glow: WINDOW_GLOW,
      });
  } else {
    add(new BoxGeometry(6.8, 3, 5.8).translate(0, -1.42, 0), '#9A7A4E');
    const flowers = season?.flowerField?.colors[0];
    const [top, side] = flowers ? [flowers, '#6B9A4C'] : ['#8DB458', '#6FA04C'];
    const tall = flowers ? 0.68 : 2;
    for (const z of [-1.87, 0, 1.87]) {
      const row = (y0: number, z0: number, y1: number, z1: number) =>
        shape([-3.3, y0, z0, 3.3, y0, z0, 3.3, y1, z1, -3.3, y0, z0, 3.3, y1, z1, -3.3, y1, z1]);
      add(row(0.06, z + 0.93, tall * 0.6, z + 0.58), side);
      add(row(tall * 0.6, z + 0.58, tall, z), top);
      add(row(tall, z, tall * 0.6, z - 0.58), top);
      add(row(tall * 0.6, z - 0.58, 0.06, z - 0.93), side);
    }
  }
}

// Vertex colours keep all parts of a model in a single draw call.
export function createSceneryModel(kind: SceneryModel, season?: SeasonParams, far = false) {
  const parts: BufferGeometry[] = [];
  const add = (
    source: BufferGeometry,
    color: string,
    { canopy = false, glow = 0 }: { canopy?: boolean; glow?: number } = {},
  ) => {
    const geometry = source.index ? source.toNonIndexed() : source.clone();
    source.dispose();
    const rgb = new Color(color);
    const { count } = geometry.getAttribute('position');
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < colors.length; i += 3) rgb.toArray(colors, i);
    geometry.setAttribute('color', new BufferAttribute(colors, 3));
    if (kind === 'tree')
      geometry.setAttribute(
        'canopyMask',
        new BufferAttribute(new Float32Array(count).fill(canopy ? 1 : 0), 1),
      );
    if (kind === 'house')
      geometry.setAttribute('glow', new BufferAttribute(new Float32Array(count).fill(glow), 1));
    parts.push(geometry);
  };
  if (far && FAR_SCENERY.has(kind)) buildFar(add, kind, season);
  else if (kind === 'karst') buildKarst(add);
  else if (kind === 'spire') buildSpire(add);
  else if (kind === 'shrub') buildShrub(add, season?.palette.treeCanopy);
  else if (kind === 'terrace') {
    // Ten narrow treads. The shader follows sampled terrain contours at each level.
    for (let i = 0; i < 10; i++) {
      const z = (i - 4.5) * 2.8;
      const vertices: number[] = [];
      const colors: number[] = [];
      const green = new Color(
        i % 4 === 0
          ? (season?.palette.terraceHigh ?? '#b7bd5b')
          : (season?.palette.terraceLow ?? '#7fb24a'),
      );
      const brown = new Color(season?.flowerField ? '#8F4F74' : VILLAGE.bank);
      const bank = new Color(season?.flowerField ? '#A8B36C' : VILLAGE.hill);
      const triangle = (a: number[], b: number[], c: number[], color: Color) => {
        vertices.push(...a, ...b, ...c);
        for (let j = 0; j < 3; j++) colors.push(color.r, color.g, color.b);
      };
      for (let col = 0; col < 3; col++) {
        const l = -14 + (col * 28) / 3,
          r = l + 28 / 3;
        const back = z - 1.4,
          front = z + 1.4;
        const top = -z + 1.45,
          bottom = -z - 1.5;
        triangle([l, top, back], [l, top, front], [r, top, front], green);
        triangle([l, top, back], [r, top, front], [r, top, back], green);
        const lip = top - 0.18;
        triangle([l, top, front], [l, lip, front], [r, lip, front], brown);
        triangle([l, top, front], [r, lip, front], [r, top, front], brown);
        triangle([l, lip, front], [l, bottom, front], [r, bottom, front], bank);
        triangle([l, lip, front], [r, bottom, front], [r, lip, front], bank);
      }
      const band = new BufferGeometry();
      band.setAttribute('position', new BufferAttribute(new Float32Array(vertices), 3));
      band.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
      band.computeVertexNormals();
      parts.push(band);
    }
  } else if (kind === 'corn') {
    add(new BoxGeometry(6.8, 3, 5.8).translate(0, -1.42, 0), '#9A7A4E');
    if (season?.flowerField) buildFlowerBed(add, season.flowerField.colors);
    else buildCorn(add);
  } else if (kind === 'house') buildHouse(add);
  else buildPine(add, season?.palette.treeCanopy);
  // Nothing here has a texture, and not every kind of part comes with coordinates for one.
  for (const p of parts) p.deleteAttribute('uv');
  const merged = mergeGeometries(parts);
  const geometry = mergeVertices(merged);
  merged.dispose();
  for (const p of parts) p.dispose();
  geometry.computeVertexNormals();
  const patch =
    kind === 'terrace'
      ? contourPatch(Boolean(season?.terraceWater))
      : kind === 'tree' && season?.palette.blossom
        ? blossomPatch(season.palette.blossom)
        : undefined;
  const material = new ToonMaterial({ vertexColors: true, flatShading: true }, { patch });
  if (kind === 'terrace')
    for (let row = 0; row < 3; row++)
      geometry.setAttribute(`terrain${row}`, new InstancedBufferAttribute(new Float32Array(0), 3));
  geometry.computeBoundingSphere();
  // Include shader-deformed contours and elevations in CPU frustum bounds.
  if (kind === 'terrace' && geometry.boundingSphere) {
    geometry.boundingSphere.center.set(0, 0, 0);
    geometry.boundingSphere.radius = 40;
  }
  return { geometry, material };
}
