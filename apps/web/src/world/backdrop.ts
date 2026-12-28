import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Mesh,
  Object3D,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
} from 'three';
import { seeded } from '../look/seeded';
import { DRAW_ORDER } from './draw-order';
import { TO_DISPLAY } from './sky-paint';
import type { SkyPaint } from './sky-paint';

/** The ground is drawn up to 1500 m; the painted peaks stand right behind its misty edge. */
const RINGS = [
  {
    peaks: 30,
    distanceM: 1905,
    widthM: [290, 430],
    heightM: [430, 720],
    haze: 0.8,
    tones: ['#5d6db0', '#6a6fbc'],
  },
  {
    peaks: 22,
    distanceM: 1720,
    widthM: [170, 330],
    heightM: [240, 560],
    haze: 0.42,
    tones: ['#34478c', '#42559c'],
  },
] as const;
const BASE_M = -150;

const LEVELS = [0, 0.2, 0.42, 0.63, 0.82, 0.955, 1];

type Triangles = { positions: number[]; rise: number[] };

function smoothstep(from: number, to: number, value: number): number {
  const t = Math.max(0, Math.min(1, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

/** One limestone tower: alternating ridges and gullies that run up to a point. */
function addTower(
  out: Triangles,
  random: () => number,
  x: number,
  z: number,
  radius: number,
  height: number,
): void {
  const sides = (4 + Math.floor(random() * 2)) * 2;
  const turn = random() * Math.PI * 2;
  const ridge = Array.from(
    { length: sides },
    (_, i) => (i % 2 ? 0.66 : 1.04) * (0.84 + random() * 0.32),
  );
  const leanX = (random() - 0.5) * radius * 0.32;
  const leanZ = (random() - 0.5) * radius * 0.32;
  const rows = LEVELS.map((t, level) => {
    const last = level === LEVELS.length - 1;
    const width = last ? 0 : radius * (1 - t) ** 0.96;
    return Array.from({ length: sides }, (_, i) => {
      const angle = turn + (i / sides) * Math.PI * 2 + (random() - 0.5) * 0.16;
      const blend = smoothstep(0.6, 1, t);
      const reach = width * (ridge[i]! * (1 - blend) + 0.92 * blend) * (0.92 + random() * 0.16);
      const jag = level === 0 || last ? 0 : (i % 2 ? -0.045 : 0.03) + (random() - 0.5) * 0.05;
      return new Vector3(
        x + Math.cos(angle) * reach + leanX * t * t,
        BASE_M + height * (t + jag),
        z + Math.sin(angle) * reach + leanZ * t * t,
      );
    });
  });
  const edgeA = new Vector3();
  const edgeB = new Vector3();
  const face = (a: Vector3, b: Vector3, c: Vector3) => {
    // The camera never leaves the middle, so the far side of every tower is wasted work.
    edgeA.subVectors(b, a);
    edgeB.subVectors(c, a);
    if (edgeA.cross(edgeB).dot(a) >= 0) return;
    for (const p of [a, b, c]) {
      out.positions.push(p.x, p.y, p.z);
      out.rise.push((p.y - BASE_M) / height);
    }
  };
  for (let level = 0; level < rows.length - 1; level++)
    for (let i = 0; i < sides; i++) {
      const next = (i + 1) % sides;
      const [a, b, c, d] = [
        rows[level]![i]!,
        rows[level]![next]!,
        rows[level + 1]![i]!,
        rows[level + 1]![next]!,
      ];
      if (level === rows.length - 2) face(a, c, b);
      else if (i % 2) {
        face(a, d, b);
        face(a, c, d);
      } else {
        face(a, c, b);
        face(b, c, d);
      }
    }
}

export function karstRingGeometry(): BufferGeometry {
  const random = seeded(99);
  const positions: number[] = [];
  const rise: number[] = [];
  const tone: number[] = [];
  const haze: number[] = [];
  const color = new Color();
  for (const ring of RINGS)
    for (let i = 0; i < ring.peaks; i++) {
      const angle = ((i + random() * 0.6) / ring.peaks) * Math.PI * 2;
      const distance = ring.distanceM * (0.97 + random() * 0.08);
      const radius = ring.widthM[0] + random() * (ring.widthM[1] - ring.widthM[0]);
      const height = ring.heightM[0] + random() ** 1.4 * (ring.heightM[1] - ring.heightM[0]);
      const [x, z] = [Math.cos(angle) * distance, Math.sin(angle) * distance];
      const tower: Triangles = { positions, rise };
      const before = rise.length;
      addTower(tower, random, x, z, radius, height);
      const side = random() * Math.PI * 2;
      for (const [turn, reach, size, tall] of [
        [0, 0.72, 0.66, 0.5],
        [2.4, 0.8, 0.56, 0.34],
      ] as const)
        addTower(
          tower,
          random,
          x + Math.cos(side + turn) * radius * reach,
          z + Math.sin(side + turn) * radius * reach,
          radius * size,
          height * (tall + random() * 0.22),
        );
      color.set(ring.tones[i % 2]!).multiplyScalar(0.94 + random() * 0.12);
      for (let k = before; k < rise.length; k++) {
        tone.push(color.r, color.g, color.b);
        haze.push(ring.haze);
      }
    }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('aTone', new Float32BufferAttribute(tone, 3));
  geometry.setAttribute('aRise', new Float32BufferAttribute(rise, 1));
  geometry.setAttribute('aHaze', new Float32BufferAttribute(haze, 1));
  return geometry;
}

const PUFFS = [
  [0, 0.16, 0, 0.74],
  [0.64, 0.02, 0.1, 0.52],
  [-0.66, 0.04, -0.08, 0.56],
  [0.2, 0, 0.5, 0.48],
  [-1.12, -0.08, 0.1, 0.36],
  [1.12, -0.08, -0.06, 0.35],
] as const;

export function cloudGeometry(seed: number): BufferGeometry {
  const random = seeded(seed);
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  for (const [x, y, z, size] of PUFFS) {
    const puff = new SphereGeometry(
      size * (0.9 + random() * 0.25),
      9,
      4,
      0,
      Math.PI * 2,
      0,
      Math.PI * 0.6,
    );
    puff.translate(x + (random() - 0.5) * 0.16, y, z + (random() - 0.5) * 0.16);
    const base = positions.length / 3;
    positions.push(...puff.getAttribute('position').array);
    normals.push(...puff.getAttribute('normal').array);
    for (const index of puff.getIndex()!.array) indices.push(base + index);
    puff.dispose();
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  geometry.setIndex(indices);
  return geometry;
}

const CLOUDS_PER_SHAPE = 30;

/** Peaks and a sea of cloud on the skyline. The whole group follows the camera. */
export class Backdrop {
  readonly group = new Group();
  private readonly peaks: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly clouds: InstancedMesh<BufferGeometry, ShaderMaterial>[];
  private readonly cloudMaterial: ShaderMaterial;

  constructor(paint: SkyPaint) {
    this.peaks = new Mesh(
      karstRingGeometry(),
      new ShaderMaterial({
        uniforms: paint,
        vertexShader: /* glsl */ `
          attribute vec3 aTone;
          attribute float aRise, aHaze;
          varying vec3 vTone, vLocal;
          varying float vRise, vHaze;
          void main() {
            vTone = aTone; vRise = aRise; vHaze = aHaze; vLocal = position;
            gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
          }`,
        fragmentShader:
          TO_DISPLAY +
          /* glsl */ `
          varying vec3 vTone, vLocal;
          varying float vRise, vHaze;
          uniform vec3 uHaze, uMist, uLit, uShade, uLightDir;
          uniform float uCover;
          void main() {
            vec3 normal = normalize( cross( dFdx( vLocal ), dFdy( vLocal ) ) );
            // Turn the light aside: with the sun straight ahead or behind, every face would be one tone.
            vec2 aside = mat2( 0.82, 0.57, -0.57, 0.82 ) * uLightDir.xz;
            float facing = dot( normal, normalize( vec3( aside.x, 0.35, aside.y ) ) );
            vec3 c = toDisplay( vTone * mix( uShade * 0.74, uLit * 1.06, smoothstep( 0.10, 0.16, facing ) ) );
            c = mix( c, uHaze, max( vHaze, uCover * 0.8 ) );
            gl_FragColor = vec4( mix( c, uMist, 1.0 - smoothstep( 0.1, 0.46, vRise ) ), 1.0 );
          }`,
      }),
    );
    this.cloudMaterial = new ShaderMaterial({
      uniforms: paint,
      vertexShader: /* glsl */ `
        varying vec3 vNormalW;
        varying float vRise;
        uniform float uTime;
        void main() {
          vec4 p = instanceMatrix * vec4( position, 1.0 );
          p.y += sin( uTime * 0.2 + p.x * 0.01 ) * 3.0;
          vNormalW = mat3( instanceMatrix ) * normal;
          vRise = position.y;
          gl_Position = projectionMatrix * modelViewMatrix * p;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vNormalW;
        varying float vRise;
        uniform vec3 uMist, uCloudLight, uCloudShade, uLightDir;
        void main() {
          vec3 normal = normalize( vNormalW );
          float light = normal.y * 0.62 + dot( normal, normalize( vec3( uLightDir.x, 0.45, uLightDir.z ) ) ) * 0.55;
          vec3 half_ = mix( uCloudShade, uCloudLight, 0.52 );
          vec3 c = mix( uCloudShade, half_, smoothstep( -0.12, 0.24, light ) );
          c = mix( c, uCloudLight, smoothstep( 0.30, 0.86, light ) );
          gl_FragColor = vec4( mix( uMist, c, smoothstep( -0.1, 0.42, vRise ) ), 1.0 );
        }`,
    });
    const random = seeded(41);
    const place = new Object3D();
    this.clouds = [1, 2].map((shape) => {
      const mesh = new InstancedMesh(cloudGeometry(shape), this.cloudMaterial, CLOUDS_PER_SHAPE);
      for (let i = 0; i < CLOUDS_PER_SHAPE; i++) {
        // Golden-angle steps spread the clouds around the circle, however few of them are drawn.
        const angle = (i + (shape - 1) / 2) * 2.399963;
        const distance = 1480 + random() * 130;
        const size = 78 + random() ** 1.5 * 110;
        place.position.set(
          Math.cos(angle) * distance,
          BASE_M + 22 + random() * 46,
          Math.sin(angle) * distance,
        );
        place.scale.set(size * 1.25, size * 0.8, size);
        place.rotation.y = random() * Math.PI * 2;
        place.updateMatrix();
        mesh.setMatrixAt(i, place.matrix);
      }
      return mesh;
    });
    for (const object of [this.peaks, ...this.clouds]) {
      object.frustumCulled = false;
      object.renderOrder = DRAW_ORDER.peaks;
      this.group.add(object);
    }
  }

  /** `detail` thins the clouds together with the rest of the scenery. */
  update(paint: SkyPaint, detail: number, foggy: boolean): void {
    this.group.visible = !foggy;
    for (const mesh of this.clouds) {
      mesh.count = Math.round(CLOUDS_PER_SHAPE * (0.4 + 0.6 * detail));
      mesh.visible = paint.uCover.value < 0.6;
      // The sea of cloud drifts slowly around the horizon.
      mesh.rotation.y = paint.uTime.value * 0.0006;
    }
  }

  dispose(): void {
    this.peaks.geometry.dispose();
    this.peaks.material.dispose();
    for (const mesh of this.clouds) {
      mesh.geometry.dispose();
      mesh.dispose();
    }
    this.cloudMaterial.dispose();
  }
}
