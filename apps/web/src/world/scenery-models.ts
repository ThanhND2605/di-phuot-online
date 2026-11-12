import type { SceneryKind } from '@phuot/shared';
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  MeshLambertMaterial,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const sceneryKinds: readonly SceneryKind[] = ['karst', 'terrace', 'corn', 'house', 'tree'];

// Vertex colours keep all parts of a model in a single draw call.
export function createSceneryModel(kind: SceneryKind) {
  const parts: BufferGeometry[] = [];
  const part = (source: BufferGeometry, color: string, x: number, y: number, z: number, rz = 0) => {
    const geometry = source.toNonIndexed();
    source.dispose();
    geometry.rotateZ(rz);
    geometry.translate(x, y, z);
    const rgb = new Color(color);
    const colors = new Float32Array(geometry.getAttribute('position').count * 3);
    for (let i = 0; i < colors.length; i += 3) rgb.toArray(colors, i);
    geometry.setAttribute('color', new BufferAttribute(colors, 3));
    parts.push(geometry);
  };
  if (kind === 'karst') {
    for (let i = 0; i < 3; i++) {
      const cone = new ConeGeometry(2.6 - i * 0.35, 9 + i * 3, 5, 1, true);
      const p = cone.getAttribute('position');
      for (let j = 0; j < p.count; j++) p.setX(j, p.getX(j) + p.getY(j) * (0.08 + i * 0.04));
      part(cone, ['#8a8c88', '#787d7a', '#9b9c93'][i]!, (i - 1) * 2.3, 3 + i * 1.5, i % 2);
    }
    part(new ConeGeometry(3.8, 3, 7, 1, true), '#536c38', 0, -0.5, 0);
  } else if (kind === 'terrace') {
    for (let i = 0; i < 5; i++) {
      part(new BoxGeometry(10 - i, 3, 2.5), '#8b7047', 0, (i - 2) * 0.9 - 1.5, (i - 2) * 2.3);
      part(new BoxGeometry(9.8 - i, 0.16, 2.3), '#7fb24a', 0, (i - 2) * 0.9 + 0.08, (i - 2) * 2.3);
    }
  } else if (kind === 'corn') {
    part(new BoxGeometry(7, 3, 6), '#80653c', 0, -1.5, 0);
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
        i % 2 ? '#35583c' : '#294d37',
        0,
        4.5 + i * 2,
        0,
      );
  }
  const geometry = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  geometry.computeVertexNormals();
  return { geometry, material: new MeshLambertMaterial({ vertexColors: true, flatShading: true }) };
}
