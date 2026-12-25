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
} from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { patchShader, ToonMaterial } from '../look/toon';
import type { ShaderPatch } from '../look/toon';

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

// Vertex colours keep all parts of a model in a single draw call.
export function createSceneryModel(kind: SceneryModel, season?: SeasonParams) {
  const parts: BufferGeometry[] = [];
  const part = (
    source: BufferGeometry,
    color: string,
    x: number,
    y: number,
    z: number,
    rz = 0,
    canopy = false,
  ) => {
    const geometry = source.index ? source.toNonIndexed() : source.clone();
    source.dispose();
    geometry.rotateZ(rz);
    geometry.translate(x, y, z);
    const rgb = new Color(color);
    const colors = new Float32Array(geometry.getAttribute('position').count * 3);
    for (let i = 0; i < colors.length; i += 3) rgb.toArray(colors, i);
    geometry.setAttribute('color', new BufferAttribute(colors, 3));
    if (kind === 'tree')
      geometry.setAttribute(
        'canopyMask',
        new BufferAttribute(new Float32Array(colors.length / 3).fill(canopy ? 1 : 0), 1),
      );
    parts.push(geometry);
  };
  if (kind === 'karst' || kind === 'shrub') {
    const rock = new IcosahedronGeometry(1, 0);
    const vertices = rock.getAttribute('position');
    for (let i = 0; i < vertices.count; i++) {
      const x = vertices.getX(i),
        y = vertices.getY(i),
        z = vertices.getZ(i);
      const warp = 1 + 0.22 * Math.sin(x * 17 + y * 11 + z * 23);
      vertices.setXYZ(
        i,
        x * warp,
        kind === 'karst' ? y * (y > 0 ? 1.8 : 3) : y * 1.6 + 1.8,
        z * warp,
      );
    }
    part(rock, kind === 'karst' ? '#a3a49c' : (season?.palette.treeCanopy ?? '#47653b'), 0, 0, 0);
    if (kind === 'shrub') part(new CylinderGeometry(0.17, 0.3, 2.8, 5), '#66533a', 0, 0.4, 0);
    else {
      const geometry = parts[0]!;
      const p = geometry.getAttribute('position');
      const c = geometry.getAttribute('color');
      for (let i = 0; i < p.count; i++) {
        const color = new Color(
          p.getY(i) < -1.3 ? '#4d6043' : p.getX(i) + p.getZ(i) > 0 ? '#8a8c88' : '#a3a49c',
        );
        c.setXYZ(i, color.r, color.g, color.b);
      }
    }
  } else if (kind === 'spire') {
    const rock = new ConeGeometry(1, 1.2, 5, 1, true);
    const p = rock.getAttribute('position');
    for (let i = 0; i < p.count; i++)
      p.setXYZ(i, p.getX(i) + p.getY(i) * 0.35, p.getY(i) < 0 ? -0.65 : p.getY(i) + 0.4, p.getZ(i));
    part(rock, '#92958d', 0, 0, 0);
    part(new ConeGeometry(1.15, 1.2, 6, 1, true), '#4d6043', 0, -0.6, 0);
  } else if (kind === 'terrace') {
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
      const brown = new Color('#a68e61');
      const bank = new Color('#8fa66b');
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
      band.setAttribute('uv', new BufferAttribute(new Float32Array((vertices.length / 3) * 2), 2));
      band.computeVertexNormals();
      parts.push(band);
    }
  } else if (kind === 'corn') {
    part(new BoxGeometry(7, 3, 6), '#80653c', 0, -1.5, 0);
    if (season?.flowerField) {
      // Luân canh sau vụ ngô: chỉ đổi hình vẽ trong đúng footprint 7 × 6 m.
      // Gộp cả luống và bông vào một geometry, giữ kind corn và vật cản cũ.
      part(new BoxGeometry(6.8, 0.25, 5.8), '#6f914e', 0, 0.1, 0);
      for (let row = 0; row < 7; row++)
        for (let col = 0; col < 8; col++) {
          const color =
            season.flowerField.colors[(row + col * 2) % season.flowerField.colors.length]!;
          // Bông nhỏ chỉ cần mặt chóp nhìn từ trên; bỏ thân khuất trong luống để giảm đỉnh.
          part(
            new ConeGeometry(0.53, 0.18, 4, 1, true),
            color,
            col * 0.85 - 2.975,
            0.75 + (col % 2) * 0.12,
            row * 0.82 - 2.46,
          );
        }
    } else {
      for (let row = 0; row < 3; row++)
        for (let col = 0; col < 4; col++) {
          part(
            new ConeGeometry(0.65, 1.8, 4, 1, true),
            (row + col) % 3 ? '#789543' : '#acb45b',
            col * 1.5 - 2.25,
            0.8,
            row * 1.7 - 1.7,
          );
        }
    }
  } else if (kind === 'house') {
    part(new BoxGeometry(7, 6, 5), '#c8a272', 0, 0.5, 0);
    part(new BoxGeometry(1.4, 2.6, 0.12), '#44382d', 0, 1.2, 2.55);
    for (const side of [-1, 1]) {
      part(new BoxGeometry(4.5, 0.3, 6.4), '#5b5f63', side * 1.9, 4.25, 0, side * -0.45);
      for (let i = 0; i < 7; i++)
        part(
          new BoxGeometry(4.5, 0.12, 0.09),
          '#737775',
          side * 1.9,
          4.43,
          i * 0.85 - 2.55,
          side * -0.45,
        );
    }
  } else {
    part(new CylinderGeometry(0.35, 0.6, 6, 5, 1, true), '#66533a', 0, 1, 0);
    for (let i = 0; i < 3; i++)
      part(
        new ConeGeometry(3.2 - i * 0.7, 4.8, 7, 1, true),
        season?.palette.treeCanopy ?? (i % 2 ? '#35583c' : '#294d37'),
        0,
        4.5 + i * 2,
        0,
        0,
        true,
      );
  }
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
