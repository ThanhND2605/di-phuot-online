import { stopModelFactories } from './landmarks/stop-models';
import {
  BoxGeometry,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Float32BufferAttribute,
  Mesh,
  MeshLambertMaterial,
  PlaneGeometry,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ToonMaterial } from '../look/toon';
import { VILLAGE, WINDOW_GLOW } from '../look/village';

// Reference silhouettes: Quan Ba summit pavilion (Tuan Nguyen Travel), Vuong
// courtyard photograph (qdnd.vn, 11 July 2017). No photographs are shipped.
// +Z is the entrance. Everything is merged into one vertex-colour draw call.
export function createLandmarkModel(id: string): Mesh<BufferGeometry, MeshLambertMaterial> {
  const factory = stopModelFactories[id];
  if (factory) return factory();
  const parts: BufferGeometry[] = [];
  const add = (source: BufferGeometry, color: string, x = 0, y = 0, z = 0, glow = 0) => {
    const g = source.index ? source.toNonIndexed() : source.clone();
    source.dispose();
    g.deleteAttribute('uv');
    g.translate(x, y, z);
    g.computeVertexNormals();
    const c = new Color(color);
    const colors = new Float32Array(g.getAttribute('position').count * 3);
    for (let i = 0; i < colors.length; i += 3) c.toArray(colors, i);
    g.setAttribute('color', new Float32BufferAttribute(colors, 3));
    g.setAttribute(
      'glow',
      new Float32BufferAttribute(new Float32Array(colors.length / 3).fill(glow), 1),
    );
    parts.push(g);
  };
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, c: string) =>
    add(new BoxGeometry(w, h, d), c, x, y, z);
  const stone = VILLAGE.stone,
    wood = VILLAGE.frame,
    roofColor = VILLAGE.roof;
  const surface = (vertices: number[], c: string, x = 0, y = 0, z = 0) => {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(vertices, 3));
    add(g, c, x, y, z);
  };
  const roof = (x: number, y: number, z: number, w: number, d: number, h: number) => {
    // Four hip planes with a concave profile and lifted corner tips.
    const rings = [
      [1, 0.35],
      [0.82, 0],
      [0.35, h * 0.65],
      [0.04, h],
    ];
    const vertices: number[] = [];
    const point = (ring: number[], corner: number) => [
      ((corner === 0 || corner === 3 ? -1 : 1) * w * ring[0]!) / 2,
      ring[1]!,
      ((corner < 2 ? -1 : 1) * d * ring[0]!) / 2,
    ];
    for (let r = 0; r < rings.length - 1; r++)
      for (let c = 0; c < 4; c++) {
        const a = point(rings[r]!, c),
          b = point(rings[r]!, (c + 1) % 4);
        const e = point(rings[r + 1]!, c),
          f = point(rings[r + 1]!, (c + 1) % 4);
        vertices.push(...a, ...e, ...b, ...b, ...e, ...f);
      }
    surface(vertices, roofColor, x, y, z);
    // Swept eave tips keep the traditional silhouette visible at riding distance.
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) {
        const g = new ConeGeometry(0.18, 1.15, 4);
        g.rotateZ(-sx * 0.6);
        add(g, VILLAGE.rib, x + (sx * w) / 2, y + 0.7, z + (sz * d) / 2);
      }
  };
  const rail = (width: number, z: number, y = 1.5) => {
    box(width, 0.28, 0.35, 0, y + 0.8, z, stone);
    for (let x = -width / 2; x <= width / 2; x += 1.5) box(0.3, 1.8, 0.3, x, y, z, stone);
  };
  const pavilion = (x: number, z: number, double: boolean) => {
    box(10, 5, 10, x, -1.8, z, VILLAGE.stoneDark);
    box(10.6, 0.3, 10.6, x, 0.85, z, VILLAGE.stoneLight);
    for (const dx of [-3.6, 3.6])
      for (const dz of [-3.6, 3.6]) {
        add(new CylinderGeometry(0.28, 0.35, 5, 6), VILLAGE.stoneLight, x + dx, 3.4, z + dz);
        box(0.8, 0.5, 0.8, x + dx, 1.1, z + dz, stone);
      }
    roof(x, 5.9, z, 11, 11, 2.7);
    if (double) {
      box(3.8, 1.5, 3.8, x, 8.3, z, VILLAGE.wallLow);
      roof(x, 8.8, z, 6.8, 6.8, 2.1);
    }
  };
  const stele = (x: number, z: number, tall: boolean) => {
    const h = tall ? 8 : 3.8;
    box(3.4, 0.7, 2.3, x, 0.35, z, VILLAGE.stone);
    box(2.4, h, 1.1, x, h / 2 + 0.65, z, VILLAGE.stoneDark);
    box(2, h - 0.8, 0.04, x, h / 2 + 0.65, z + 0.57, VILLAGE.stoneLight);
    // Shallow dark strokes suggest cut lettering without textures or extra draws.
    for (let row = 0; row < (tall ? 8 : 4); row++)
      for (let col = 0; col < 3; col++) {
        box(0.27, 0.055, 0.025, x + (col - 1) * 0.47, h + 0.1 - row * 0.64, z + 0.6, VILLAGE.roof);
        box(0.055, 0.24, 0.025, x + (col - 1) * 0.47, h - row * 0.64, z + 0.6, VILLAGE.roof);
      }
  };
  if (id === 'nui-doi-co-tien') {
    for (const [cx, height] of [
      [-120, 94],
      [120, 88],
    ]) {
      const vertices: number[] = [];
      const point = (r: number, a: number) => {
        const radius = (125 * r) / 12;
        return [
          cx! + radius * Math.cos(a),
          height! * Math.cos(((r / 12) * Math.PI) / 2) ** 1.65,
          radius * Math.sin(a),
        ];
      };
      for (let r = 0; r < 12; r++)
        for (let a = 0; a < 32; a++) {
          const t = (a * Math.PI) / 16,
            u = ((a + 1) * Math.PI) / 16;
          const p = point(r, t),
            q = point(r + 1, t),
            s = point(r + 1, u),
            v = point(r, u);
          vertices.push(...p, ...s, ...q);
          if (r > 0) vertices.push(...p, ...v, ...s);
        }
      surface(vertices, '#7FA65A');
    }
    // Irregular green/gold paddies wrap the base; runtime conforms them to terrain.
    for (let x = -240; x <= 240; x += 60)
      // Only behind the hills: the road passes ~150 m in front (+Z).
      for (const z of [-150]) box(57, 0.25, 32, x, 0.15, z, (x / 60) % 2 ? '#D9BE55' : '#8DB35A');
  } else if (id === 'dinh-thu-ho-vuong') {
    box(42, 6, 64, 0, -2.6, 0, VILLAGE.stoneDark);
    for (const x of [-21, 21]) box(1.5, 3.5, 64, x, 1.75, 0, stone);
    box(42, 3.5, 1.5, 0, 1.75, -32, stone);
    for (const x of [-13, 13]) box(16, 3.5, 1.5, x, 1.75, 32, stone);
    for (const z of [-23, -3, 17]) {
      box(32, 6.8, 8, 0, 3.8, z, VILLAGE.wall);
      box(33, 0.25, 9.5, 0, 4, z, wood);
      roof(0, 7.3, z, 35, 11, 2.8);
      for (const x of [-13, -8, -3, 3, 8, 13]) {
        box(0.3, 6.5, 0.3, x, 3.65, z + 4.5, wood);
        for (const y of [2.2, 5.6]) {
          box(2.4, 2.3, 0.15, x, y, z + 4.1, VILLAGE.frame);
          // The upper row is lit in the evening; a post divides the panes.
          if (y > 4) add(new PlaneGeometry(1.9, 1.7), VILLAGE.window, x, y, z + 4.19, WINDOW_GLOW);
        }
      }
      // Alternating raised channels across the gray âm-dương tiled slopes.
      for (let x = -15; x <= 15; x += 1.5)
        for (const side of [-1, 1]) {
          const g = new BoxGeometry(0.12, 0.12, 4.6);
          g.rotateX(side * 0.43);
          add(g, VILLAGE.rib, x, 8.2, z + side * 2.5);
        }
    }
    for (const x of [-16, 16]) {
      box(5, 6.8, 42, x, 3.8, -3, VILLAGE.wallLow);
      roof(x, 7.3, -3, 7, 45, 1.8);
    }
    for (const x of [-3.4, 3.4]) box(1, 5, 2, x, 2.5, 32, stone);
    roof(0, 5.2, 32, 10, 4.5, 2);
    for (const x of [-18, -11, 11, 18]) {
      add(new CylinderGeometry(0.38, 0.65, 13, 6), VILLAGE.bark, x, 6.5, 39);
      for (let tier = 0; tier < 3; tier++)
        add(
          new ConeGeometry(3.6 - tier * 0.7, 8, 7),
          tier % 2 ? VILLAGE.pineDark : VILLAGE.pine,
          x,
          10 + tier * 3.1,
          39,
        );
    }
  } else if (id === 'cong-troi-quan-ba') {
    pavilion(0, -3, true);
    stele(8, 4, false);
    rail(20, -10);
    for (let step = 0; step < 4; step++)
      box(5, 0.25, 1.2, 0, 0.85 - step * 0.23, 3 + step, VILLAGE.stoneLight);
  } else if (id === 'cot-co-lung-cu') {
    // User-supplied silhouette: Dragon Mountain, hexagonal relief base and broad flag.
    // A low polygon hill makes the summit readable even with coarse terrain tiles.
    add(new CylinderGeometry(12, 32, 18, 12), VILLAGE.hill, 0, 4, 0);
    add(new CylinderGeometry(13, 15, 3, 6), VILLAGE.stone, 0, 14, 0);
    add(new CylinderGeometry(9, 11, 3, 6), '#D9BC86', 0, 17, 0);
    add(new CylinderGeometry(6, 7, 17, 6), '#E9CD97', 0, 27, 0);
    add(new CylinderGeometry(8, 7, 2, 6), '#F3DDB0', 0, 36, 0);
    // Raised relief panels echo the stone base without tiny texture-like detail.
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      const panel = new BoxGeometry(5, 2, 0.5);
      panel.rotateY(a);
      add(panel, '#B98F55', Math.sin(a) * 8, 17, Math.cos(a) * 8);
    }
    for (let i = 0; i < 12; i++) box(7, 1.5, 2.2, 0, 14 - i * 1.3, 10 + i * 2, VILLAGE.stoneLight);
    add(new CylinderGeometry(0.55, 0.8, 22, 8), '#FFF0CF', 0, 47, 0);
    // Thin solid cloth and stars on both faces stay visible from either approach.
    const flagStart = parts.length;
    box(18, 12, 0.18, 9, 51, 0, '#DA251D');
    for (const side of [-1, 1]) {
      const vertices: number[] = [];
      for (let i = 0; i < 10; i++) {
        const a = (i * Math.PI) / 5,
          b = ((i + 1) * Math.PI) / 5;
        const r = i % 2 ? 1.45 : 3.6,
          q = i % 2 ? 3.6 : 1.45;
        const p = [9 + Math.sin(a) * r, 51 + Math.cos(a) * r, side * 0.11];
        const n = [9 + Math.sin(b) * q, 51 + Math.cos(b) * q, side * 0.11];
        vertices.push(9, 51, side * 0.11, ...(side > 0 ? n : p), ...(side > 0 ? p : n));
      }
      surface(vertices, '#FFDD33');
    }
    // Present the flag broadside to riders climbing the final northbound approach.
    for (const part of parts.slice(flagStart)) part.rotateY(Math.PI / 2);
  } else if (id === 'ma-pi-leng') {
    // Tall retaining wall: the real viewing deck is built out from the road over the gorge.
    box(24, 24, 18, 0, -11.5, 0, VILLAGE.stoneDark);
    pavilion(-5, -2, false);
    stele(7, 3, true);
    rail(24, -8);
    rail(8, 8);
  } else throw new Error(`Unknown landmark: ${id}`);
  const geometry = mergeGeometries(parts, false);
  for (const part of parts) part.dispose();
  if (!geometry) throw new Error(`Cannot merge landmark: ${id}`);
  geometry.computeBoundingSphere();
  const triangles = geometry.getAttribute('position').count / 3;
  if (triangles > 3000) throw new Error(`Landmark ${id} exceeds triangle budget: ${triangles}`);
  const mesh = new Mesh(geometry, new ToonMaterial({ vertexColors: true, flatShading: true }));
  mesh.name = id;
  return mesh;
}
