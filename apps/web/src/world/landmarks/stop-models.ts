import {
  BoxGeometry,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Float32BufferAttribute,
  Mesh,
  MeshLambertMaterial,
  SphereGeometry,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildingPalette as c } from '../buildings/style';
import { ToonMaterial } from '../../look/toon';

// A single vertex-colour mesh per stop; +Z is the public entrance. Negative Y
// belongs exclusively to the retaining plinth, extended by LandmarkLayer.
class Builder {
  parts: BufferGeometry[] = [];
  add(g: BufferGeometry, color: string, x: number, y: number, z: number) {
    const part = g.toNonIndexed();
    g.dispose();
    part.deleteAttribute('uv');
    part.translate(x, y, z);
    const colors = new Float32Array(part.getAttribute('position').count * 3);
    const rgb = new Color(color);
    for (let i = 0; i < colors.length; i += 3) rgb.toArray(colors, i);
    part.setAttribute('color', new Float32BufferAttribute(colors, 3));
    this.parts.push(part);
  }
  box(w: number, h: number, d: number, x: number, y: number, z: number, color: string) {
    this.add(new BoxGeometry(w, h, d), color, x, y, z);
  }
  ball(r: number, x: number, y: number, z: number, color: string) {
    this.add(new SphereGeometry(r, 8, 6), color, x, y, z);
  }
  base(w: number, d: number) {
    this.box(w, 1.3, d, 0, -0.35, 0, c.stone);
    this.box(w, 0.15, d, 0, 0.375, 0, c.cream);
  }
  roof(x: number, y: number, z: number, w: number, d: number, color: string, thatch = false) {
    const pitch = 0.48;
    for (const side of [-1, 1]) {
      const g = new BoxGeometry(w, 0.42, d / 2 / Math.cos(pitch));
      g.rotateX(side * pitch);
      this.add(g, color, x, y + (d / 4) * Math.tan(pitch), z + (side * d) / 4);
      // Broad alternating channels read as clay tiles or bundled palm leaves.
      for (let u = -w / 2 + 0.25; u < w / 2; u += thatch ? 0.65 : 0.55) {
        const rib = new BoxGeometry(thatch ? 0.22 : 0.12, 0.12, d / 2 / Math.cos(pitch));
        rib.rotateX(side * pitch);
        this.add(
          rib,
          thatch ? '#b7a575' : '#959b99',
          x + u,
          y + (d / 4) * Math.tan(pitch) + 0.25,
          z + (side * d) / 4,
        );
      }
    }
    this.box(w + 0.2, 0.38, 0.4, x, y + (d / 2) * Math.tan(pitch) + 0.1, z, color);
  }
  house(x: number, z: number, w: number, d: number, two: boolean, thatch = false, stone = false) {
    const h = two ? 5.4 : 2.6;
    this.box(w, h, d, x, 0.45 + h / 2, z, stone ? c.stone : c.earth);
    this.box(w + 0.1, 0.3, d + 0.1, x, 0.6, z, c.wood);
    const front = z + d / 2;
    this.box(1.2, 2, 0.12, x, 1.45, front + 0.08, c.wood);
    for (const side of [-1, 1]) {
      this.box(1.05, 1.15, 0.15, x + side * w * 0.3, 2, front + 0.1, c.dark);
      this.box(0.1, 1.2, 0.18, x + side * w * 0.3, 2, front + 0.12, c.cream);
    }
    if (two) {
      this.box(w + 0.2, 0.3, d + 1.2, x, 3.2, z + 0.4, c.wood);
      for (const side of [-1, 0, 1])
        this.box(1.15, 1.4, 0.15, x + side * w * 0.3, 4.5, front + 0.1, c.wood);
      this.box(w, 0.18, 0.18, x, 4, front + 0.9, c.wood);
      for (let u = -w / 2 + 0.3; u < w / 2; u += 0.6)
        this.box(0.1, 0.8, 0.1, x + u, 3.6, front + 0.9, c.wood);
    }
    for (const side of [-1, 1])
      this.box(0.22, 2.4, 0.22, x + side * (w / 2 - 0.3), 1.65, front + 1, c.wood);
    this.roof(x, 2.8, front + 0.5, w + 0.4, 1.7, thatch ? '#8a7855' : c.tile, thatch);
    this.roof(x, h + 0.5, z, w + 0.8, d + 1.2, thatch ? '#96835b' : c.tile, thatch);
    if (stone)
      for (let row = 0; row < 4; row++)
        for (let col = 0; col < 5; col++)
          this.box(
            0.72,
            0.04,
            0.04,
            x - w / 2 + 0.6 + (col * (w - 1)) / 5 + (row % 2) * 0.18,
            0.9 + row * 0.5,
            front + 0.09,
            '#d0c8b4',
          );
  }
  finish(id: string) {
    const geometry = mergeGeometries(this.parts, false);
    this.parts.forEach((p) => p.dispose());
    if (!geometry) throw new Error(`Cannot merge ${id}`);
    geometry.computeBoundingSphere();
    const mesh = new Mesh(geometry, new ToonMaterial({ vertexColors: true, flatShading: true }));
    mesh.name = id;
    return mesh;
  }
}

export function createHaGiangModel() {
  const b = new Builder();
  b.base(12, 10);
  // Stone paving joints surround the oversized, unlettered Vietnamese milestone.
  for (let x = -5; x <= 5; x += 2) b.box(0.04, 0.02, 9, x, 0.46, 0, '#bcb5a5');
  for (let z = -4; z <= 4; z += 2) b.box(11, 0.02, 0.04, 0, 0.46, z, '#bcb5a5');
  b.box(3.4, 0.6, 2.7, 0, 0.75, 0, c.stone);
  b.box(2.4, 3, 1.5, 0, 2.5, 0, c.cream);
  b.box(2.4, 0.9, 1.5, 0, 4.425, 0, c.lantern);
  const cap = new CylinderGeometry(1.2, 1.2, 1.5, 16, 1, false, 0, Math.PI);
  cap.rotateZ(Math.PI / 2);
  cap.rotateY(Math.PI / 2);
  b.add(cap, c.lantern, 0, 4.85, 0);
  for (const x of [-4.3, 4.3]) {
    b.box(2, 0.7, 6, x, 0.8, -0.8, c.stone);
    b.box(1.7, 0.2, 5.7, x, 1.2, -0.8, '#779864');
    for (let z = -3; z <= 1.5; z += 1.1) {
      b.ball(0.38, x, 1.45, z, c.coral);
      b.ball(0.26, x + 0.45, 1.4, z + 0.3, '#f3d78a');
    }
  }
  return b.finish('tp-ha-giang');
}
export function createDongVanModel() {
  const b = new Builder();
  b.base(25, 12);
  for (const x of [-8, 0, 8]) {
    b.house(x, -1, 7.8, 6, true);
    for (const side of [-1, 1]) {
      b.box(0.06, 0.6, 0.06, x + side * 2.7, 2.9, 3.2, c.wood);
      b.ball(0.48, x + side * 2.7, 2.5, 3.2, c.lantern);
      b.box(0.08, 0.4, 0.08, x + side * 2.7, 1.95, 3.2, '#e7bf6e');
    }
  }
  return b.finish('pho-co-dong-van');
}
export function createMeoVacModel() {
  const b = new Builder();
  b.base(24, 16);
  for (const x of [-7, 7]) b.house(x, -4, 6, 5, false, false, true);
  for (const x of [-10, -5, 0, 5, 10])
    for (const z of [1, 6]) b.box(0.25, 3.6, 0.25, x, 2.2, z, c.wood);
  b.roof(0, 4.1, 3.5, 22, 7, c.tile);
  for (const x of [-7.5, -2.5, 2.5, 7.5]) {
    b.box(3.6, 0.35, 1.7, x, 1.6, 5.2, c.wood);
    for (const dx of [-1.4, 1.4]) b.box(0.2, 1.1, 1.2, x + dx, 1, 5.2, c.wood);
    for (let i = 0; i < 4; i++)
      b.ball(0.24, x - 1.1 + i * 0.7, 2, 5.2, i % 2 ? '#b8c47b' : c.coral);
    b.box(2.7, 0.6, 1.1, x, 0.75, 2.2, c.mint);
  }
  return b.finish('meo-vac');
}
export function createDuGiaModel() {
  const b = new Builder();
  b.base(24, 16);
  b.house(-6, -3, 6, 5, false, true);
  b.house(3, -4, 5.5, 4.5, false, true);
  b.house(-7, 4, 5, 4, false, true);
  for (let i = 0; i < 3; i++) {
    b.box(9 - i, 0.6 + i * 0.5, 2.1, 5, 0.75 + i * 0.25, 6 - i * 2.1, '#a78e60');
    b.box(8.7 - i, 0.12, 1.8, 5, 1.1 + i * 0.5, 6 - i * 2.1, i % 2 ? '#b9be70' : '#95ad68');
    for (let x = 2; x < 8; x += 1)
      b.box(0.12, 0.25, 1.4, x, 1.26 + i * 0.5, 6 - i * 2.1, '#7c984e');
  }
  return b.finish('du-gia');
}
// Shared carpentry keeps the two viewpoints in the same family; their silhouettes
// differ deliberately: an open timber deck versus an asymmetric roof and cairn.
function railing(b: Builder, width: number, z: number) {
  for (const y of [1.15, 2]) b.box(width, 0.16, 0.2, 0, y, z, c.wood);
  for (let x = -width / 2; x <= width / 2; x += 1.5) b.box(0.22, 1.8, 0.22, x, 1.35, z, c.wood);
}
function flowerBasket(b: Builder, x: number, z: number, color: string) {
  b.add(new CylinderGeometry(0.65, 0.42, 0.9, 8), c.earth, x, 0.9, z);
  for (const y of [0.65, 0.95, 1.25])
    b.add(new CylinderGeometry(0.66, 0.66, 0.07, 8), c.wood, x, y, z);
  for (let i = 0; i < 5; i++) {
    const a = (i * Math.PI * 2) / 5;
    const dx = Math.cos(a) * 0.4,
      dz = Math.sin(a) * 0.4;
    b.box(0.07, 0.9, 0.07, x + dx, 1.65, z + dz, '#779864');
    b.ball(0.27, x + dx, 2.05 + (i % 2) * 0.18, z + dz, color);
  }
}
function bench(b: Builder, x: number, z: number) {
  b.box(3.2, 0.22, 0.85, x, 1.1, z, c.wood);
  b.box(3.2, 0.6, 0.16, x, 1.65, z - 0.4, c.wood);
  for (const dx of [-1.2, 1.2]) b.box(0.22, 0.65, 0.7, x + dx, 0.77, z, c.dark);
}
export function createBacSumModel() {
  const b = new Builder();
  b.base(13, 11);
  // Broad wooden boards make this an open lookout, not another roadside house.
  for (let x = -6; x <= 6; x += 0.6) b.box(0.56, 0.16, 10.5, x, 0.53, 0, c.wood);
  railing(b, 12, -4.9);
  for (const x of [-6, 6]) {
    for (const z of [-3, -1, 1, 3]) b.box(0.22, 1.8, 0.22, x, 1.35, z, c.wood);
    for (const y of [1.15, 2]) b.box(0.2, 0.16, 8, x, y, -0.9, c.wood);
  }
  b.box(2.6, 0.55, 2.2, -3.3, 0.9, -2, c.stone);
  b.add(new CylinderGeometry(0.65, 1, 3.3, 5), c.stone, -3.3, 2.8, -2);
  b.box(1, 1.9, 0.12, -3.3, 2.8, -1.18, c.cream);
  bench(b, 2.8, -3);
  flowerBasket(b, -4.7, 3.6, c.coral);
  flowerBasket(b, 4.7, 3.6, '#f3d78a');
  const mesh = b.finish('doc-bac-sum');
  // A small lookout fits the surveyed shelf without a tall retaining wall.
  mesh.geometry.scale(0.55, 1, 0.55);
  mesh.geometry.computeBoundingSphere();
  return mesh;
}
export function createThamMaModel() {
  const b = new Builder();
  b.base(16, 11);
  railing(b, 15, -4.8);
  for (const x of [-6.5, -1])
    for (const z of [-3.8, 0.5]) b.box(0.28, 3.2, 0.28, x, 2.05, z, c.wood);
  b.roof(-3.75, 3.7, -1.65, 7, 6, c.tile);
  bench(b, -3.75, -2.8);
  // Offset, irregular courses give the cairn a stacked limestone silhouette.
  for (let row = 0; row < 4; row++)
    for (let col = 0; col < 3; col++) {
      const rock = new CylinderGeometry(0.65, 0.8, 0.65, 5);
      rock.rotateY(row * 0.4 + col * 0.3);
      b.add(
        rock,
        row % 2 ? '#bcb5a5' : c.stone,
        2.7 + col * (1 - row * 0.16),
        0.8 + row * 0.58,
        -2 + (col % 2) * 0.3,
      );
    }
  for (const [x, z] of [
    [-6, 3.5],
    [1.5, 2.8],
    [4, 3.5],
    [6.3, 2.5],
  ])
    flowerBasket(b, x!, z!, x! < 2 ? '#f3d78a' : '#e9b8c8');
  const mesh = b.finish('doc-tham-ma');
  // Preserve the floor datum while giving the compact shelter a low chibi roof.
  mesh.geometry.translate(0, -0.45, 0);
  mesh.geometry.scale(0.3, 0.6, 0.3);
  mesh.geometry.translate(0, 0.45, 0);
  mesh.geometry.computeBoundingSphere();
  return mesh;
}
export function createYenMinhModel() {
  const b = new Builder();
  b.base(23, 18);
  b.house(0, 0, 7, 5, false);
  bench(b, -5.8, 5.5);
  bench(b, 4.8, 5.5);
  // Taller layered crowns distinguish this authored grove from scenery saplings.
  for (const [x, z, h] of [
    [-8, -5, 12],
    [0, -6, 14],
    [8, -5, 13],
    [-9, 2, 11],
    [9, 2, 12],
  ]) {
    b.add(new CylinderGeometry(0.35, 0.6, h!, 7), c.wood, x!, 0.45 + h! / 2, z!);
    for (let tier = 0; tier < 3; tier++)
      b.add(
        new ConeGeometry(2.4 - tier * 0.5, 5, 8),
        tier % 2 ? '#719777' : '#507b67',
        x!,
        h! - 4 + tier * 2,
        z!,
      );
  }
  const mesh = b.finish('yen-minh');
  // A compact grove fits the surveyed shelf; retain tall pine silhouettes and
  // the floor datum while reducing the terrace's downhill retaining face.
  mesh.geometry.translate(0, -0.45, 0);
  mesh.geometry.scale(0.4, 0.65, 0.4);
  mesh.geometry.translate(0, 0.45, 0);
  mesh.geometry.computeBoundingSphere();
  return mesh;
}
export const stopModelFactories: Record<
  string,
  (() => Mesh<BufferGeometry, MeshLambertMaterial>) | undefined
> = {
  'tp-ha-giang': createHaGiangModel,
  'pho-co-dong-van': createDongVanModel,
  'meo-vac': createMeoVacModel,
  'du-gia': createDuGiaModel,
  'doc-bac-sum': createBacSumModel,
  'doc-tham-ma': createThamMaModel,
  'yen-minh': createYenMinhModel,
};
