import { placeFlowers, TERRAIN_TILE_SIZE_M } from '@phuot/shared';
import type { SeasonParams } from '@phuot/shared';
import {
  BufferAttribute,
  BufferGeometry,
  Camera,
  Mesh,
  Color,
  Group,
  InstancedMesh,
  Object3D,
} from 'three';
import type { TerrainStreamer } from './streamers';
import { createSurfaceSampler, type SceneryLayer } from './SceneryLayer';
import { ToonMaterial } from '../look/toon';

// Một instance là mười cụm bông chóp thấp, to nhỏ và đậm nhạt khác nhau: 40 tam giác, không
// texture và không bóng đổ. Cụm đủ rộng để mảng vẫn liền ở detail thấp.
function flowerTuft() {
  const positions: number[] = [];
  const colors: number[] = [];
  const tones = [1, 0.78, 1.18, 0.9, 1.06];
  for (let flower = 0; flower < 10; flower++) {
    const angle = flower * 2.399963229728653;
    const out = Math.sqrt((flower + 0.35) / 10) * 1.12;
    const radius = 0.24 + ((flower * 7) % 5) * 0.045;
    const [x, z] = [Math.cos(angle) * out, Math.sin(angle) * out];
    const base = ((flower * 3) % 4) * 0.05;
    const tone = tones[flower % tones.length]!;
    for (let side = 0; side < 4; side++) {
      const a = angle + (side * Math.PI) / 2;
      const b = a + Math.PI / 2;
      positions.push(x, base + radius * 0.62, z);
      positions.push(x + Math.cos(b) * radius, base, z + Math.sin(b) * radius);
      positions.push(x + Math.cos(a) * radius, base, z + Math.sin(a) * radius);
      for (let i = 0; i < 9; i++) colors.push(tone);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  geometry.computeVertexNormals();
  return geometry;
}

type FlowerTile = { mesh: InstancedMesh; signature: string };

/** Một mesh mỗi tile với instance color; hoa không đăng ký vào chỉ mục vật cản. */
export class FlowerLayer {
  readonly group = new Group();
  private tiles = new Map<string, FlowerTile>();
  private geometry = flowerTuft();
  private material = new ToonMaterial({ vertexColors: true, flatShading: true });
  // Cache theo mesh đất: LOD đổi không cần phân bucket tam giác và đặt mảng lại.
  private surfaces = new WeakMap<Mesh, ReturnType<typeof createSurfaceSampler>>();
  private patches = new WeakMap<Mesh, ReturnType<typeof placeFlowers>>();
  private signature = '';
  count = 0;
  update(
    terrain: TerrainStreamer,
    scenery: SceneryLayer,
    season: SeasonParams,
    seed: number,
    camera: Camera,
  ) {
    const signature = `${season.id}:${seed}`;
    if (signature !== this.signature) {
      this.clear();
      this.patches = new WeakMap();
      this.signature = signature;
    }
    for (const [key, entry] of this.tiles)
      if (!terrain.tiles.has(key)) {
        this.release(entry);
        this.tiles.delete(key);
      }
    // LOD chỉ cập nhật khi đi qua ô 100 m, tránh dựng mesh lại mỗi frame.
    const viewX = Math.floor(camera.position.x / 100) * 100 + 50;
    const viewZ = Math.floor(camera.position.z / 100) * 100 + 50;
    const viewSignature = `${viewX}:${viewZ}:${scenery.detail.level}`;
    const ordered = [...terrain.tiles].sort(
      ([, a], [, b]) =>
        Math.hypot(
          (a.coord.ix + 0.5) * TERRAIN_TILE_SIZE_M - viewX,
          -(a.coord.iy + 0.5) * TERRAIN_TILE_SIZE_M - viewZ,
        ) -
        Math.hypot(
          (b.coord.ix + 0.5) * TERRAIN_TILE_SIZE_M - viewX,
          -(b.coord.iy + 0.5) * TERRAIN_TILE_SIZE_M - viewZ,
        ),
    );
    if (season.flowerField)
      for (const [key, tile] of ordered) {
        const old = this.tiles.get(key);
        if (old?.signature === viewSignature) continue;
        const ground = terrain.meshes.get(key);
        if (!ground) continue;
        let sample = this.surfaces.get(ground);
        if (!sample) {
          sample = createSurfaceSampler(ground);
          this.surfaces.set(ground, sample);
        }
        let patches = this.patches.get(ground);
        if (!patches) {
          patches = placeFlowers(scenery.placementInput(tile), season.flowerField);
          this.patches.set(ground, patches);
        }
        const work = patches.map((patch) => {
          const distance = Math.hypot(patch.x - viewX, -patch.z - viewZ);
          // Gần đường/camera luôn giữ ít nhất nửa mật độ, xa giảm mạnh để tiết kiệm GPU.
          const count =
            distance < 370
              ? Math.round(64 * Math.max(0.5, scenery.detail.level))
              : distance < 670
                ? Math.round(16 * scenery.detail.level)
                : 0;
          return { patch, count };
        });
        const mesh = new InstancedMesh(
          this.geometry,
          this.material,
          work.reduce((sum, item) => sum + item.count, 0),
        );
        const transform = new Object3D();
        const color = new Color();
        mesh.count = 0;
        for (const { patch, count } of work)
          for (let i = 0; i < count; i++) {
            const angle = i * 2.399963229728653;
            const radius = Math.sqrt(i / count) * (patch.radius - 1.36);
            const x = patch.x + Math.cos(angle) * radius,
              z = patch.z + Math.sin(angle) * radius;
            const y = sample(x, -z);
            if (y === undefined) continue;
            transform.position.set(x, y + 0.16, -z);
            // Nghiêng cụm theo mặt đất để mép hoa không chìm vào triền dốc.
            const east = sample(x + 1, -z) ?? y,
              west = sample(x - 1, -z) ?? y;
            const north = sample(x, -z + 1) ?? y,
              south = sample(x, -z - 1) ?? y;
            transform.rotation.set(-Math.atan2(north - south, 2), 0, Math.atan2(east - west, 2));
            transform.updateMatrix();
            mesh.setMatrixAt(mesh.count, transform.matrix);
            mesh.setColorAt(
              mesh.count++,
              color.set(patch.color).multiplyScalar(0.94 + (i % 3) * 0.06),
            );
          }
        mesh.computeBoundingSphere();
        if (old) this.release(old);
        this.tiles.set(key, { mesh, signature: viewSignature });
        this.group.add(mesh);
        // Giới hạn một tile mỗi frame, giữ mesh cũ cho đến khi mesh thay thế sẵn sàng.
        break;
      }
    this.count = [...this.tiles.values()].reduce((sum, entry) => sum + entry.mesh.count, 0);
    const telemetry = document.querySelector<HTMLElement>('[data-ride-speed]');
    if (telemetry) {
      telemetry.dataset.flowerInstances = String(this.count);
      telemetry.dataset.flowerPending = String(
        season.flowerField
          ? ordered.filter(([key]) => this.tiles.get(key)?.signature !== viewSignature).length
          : 0,
      );
      telemetry.dataset.season = season.id;
    }
  }
  private release(entry: FlowerTile) {
    this.group.remove(entry.mesh);
    entry.mesh.dispose();
  }
  private clear() {
    for (const entry of this.tiles.values()) this.release(entry);
    this.tiles.clear();
  }
  dispose() {
    this.clear();
    this.geometry.dispose();
    this.material.dispose();
  }
}
