import { createLocalProjection, POI_KINDS, sampleRouteAt } from '@phuot/shared';
import type { Poi, PoiKind, Route } from '@phuot/shared';
import {
  CanvasTexture,
  CapsuleGeometry,
  CircleGeometry,
  DoubleSide,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Object3D,
  Raycaster,
  SRGBColorSpace,
  Vector3,
} from 'three';
import type { Camera } from 'three';
import { TERRAIN_CARVE } from './terrain-config';

const colors: Record<PoiKind, string> = {
  food: '#ffc49e',
  fuel: '#a8dbf4',
  lodging: '#d9c2f0',
  repair: '#b1e8cf',
};
const icons: Record<PoiKind, string> = { food: '🍜', fuel: '⛽', lodging: '🛏', repair: '🔧' };
type Marker = {
  distM: number;
  x: number;
  z: number;
  elevM: number;
  kind: PoiKind;
  row: number;
  large: boolean;
};

/** Four board batches plus one rounded wooden post batch, including named main stops. */
export class PoiMarkers {
  readonly group = new Group();
  private readonly markers: Marker[];
  private readonly boards = new Map<PoiKind, InstancedMesh<CircleGeometry, MeshBasicMaterial>>();
  private readonly posts: InstancedMesh<CapsuleGeometry, MeshLambertMaterial>;
  private readonly textures: CanvasTexture[] = [];
  private readonly transform = new Object3D();
  private readonly ray = new Raycaster(new Vector3(), new Vector3(0, -1, 0));
  private active: Marker[] = [];
  private heights: number[] = [];
  private signature = '';
  private terrainVersion = '';
  count = 0;

  constructor(route: Route, pois: readonly Poi[]) {
    const projection = createLocalProjection(route.origin);
    const entries = [
      ...pois.map((p) => ({ ...p, large: false, row: 0 })),
      ...route.stops.map((p, i) => ({ ...p, kind: 'lodging' as const, large: true, row: i + 1 })),
    ];
    const occupied: { distM: number; side: number }[] = [];
    this.markers = entries.map((p) => {
      const point = sampleRouteAt(route.points, p.distM);
      const local = projection.toLocal(p);
      const rightX = Math.cos(point.headingRad);
      const rightY = -Math.sin(point.headingRad);
      const side = (local.x - point.x) * rightX + (local.y - point.y) * rightY < 0 ? -1 : 1;
      // Separate colocated destinations along the shoulder so boards do not hide one another.
      let displayDistM = p.distM;
      while (
        occupied.some((other) => other.side === side && Math.abs(other.distM - displayDistM) < 5)
      ) {
        displayDistM += p.distM > route.lengthM - 50 ? -5 : 5;
      }
      occupied.push({ distM: displayDistM, side });
      const display = sampleRouteAt(route.points, displayDistM);
      const displayRightX = Math.cos(display.headingRad);
      const displayRightY = -Math.sin(display.headingRad);
      // Keep the complete board outside the asphalt, on the carved shoulder.
      const offset = side * (TERRAIN_CARVE.halfWidthM + 2.1);
      return {
        distM: p.distM,
        x: display.x + displayRightX * offset,
        z: -(display.y + displayRightY * offset),
        elevM: display.elevM,
        kind: p.kind,
        row: p.row,
        large: p.large,
      };
    });
    this.posts = new InstancedMesh(
      new CapsuleGeometry(0.16, 2.7, 4, 8),
      new MeshLambertMaterial({ color: '#bd9470' }),
      entries.length,
    );
    this.posts.count = 0;
    this.posts.frustumCulled = false;
    this.group.add(this.posts);
    for (const kind of POI_KINDS) {
      const names = kind === 'lodging' ? ['', ...route.stops.map((s) => s.name)] : [''];
      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 512 * names.length;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Cannot draw POI signs');
      names.forEach((name, row) => {
        const y = row * 512;
        ctx.fillStyle = colors[kind];
        ctx.fillRect(0, y, 512, 512);
        ctx.strokeStyle = '#fff8ef';
        ctx.lineWidth = 16;
        ctx.beginPath();
        ctx.arc(256, y + 256, 233, 0, Math.PI * 2);
        ctx.stroke();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '150px sans-serif';
        if (kind === 'lodging') {
          const cy = y + (name ? 185 : 256);
          ctx.fillStyle = '#62516f';
          ctx.fillRect(156, cy - 5, 200, 55);
          ctx.fillRect(146, cy - 65, 18, 145);
          ctx.fillRect(346, cy + 15, 18, 65);
          ctx.fillStyle = '#fff8ef';
          ctx.fillRect(172, cy - 38, 48, 28);
          ctx.fillRect(226, cy - 30, 116, 30);
        } else ctx.fillText(icons[kind], 256, y + (name ? 185 : 256));
        if (name) {
          ctx.fillStyle = '#493e51';
          ctx.font = 'bold 38px sans-serif';
          const words = name.split(' ');
          const mid = Math.ceil(words.length / 2);
          ctx.fillText(words.slice(0, mid).join(' '), 256, y + 325, 400);
          ctx.fillText(words.slice(mid).join(' '), 256, y + 375, 390);
        }
      });
      const texture = new CanvasTexture(canvas);
      texture.colorSpace = SRGBColorSpace;
      this.textures.push(texture);
      const geometry = new CircleGeometry(1, 32);
      geometry.setAttribute(
        'atlasRow',
        new InstancedBufferAttribute(new Float32Array(entries.length), 1),
      );
      const material = new MeshBasicMaterial({ map: texture, side: DoubleSide });
      material.onBeforeCompile = (shader) => {
        shader.vertexShader = 'attribute float atlasRow;\n' + shader.vertexShader;
        shader.vertexShader = shader.vertexShader.replace(
          '#include <uv_vertex>',
          `#include <uv_vertex>\n vMapUv.y = (vMapUv.y + ${names.length - 1}.0 - atlasRow) / ${names.length}.0;`,
        );
      };
      material.customProgramCacheKey = () => `poi-atlas-${names.length}`;
      const mesh = new InstancedMesh(geometry, material, entries.length);
      mesh.count = 0;
      mesh.frustumCulled = false;
      this.boards.set(kind, mesh);
      this.group.add(mesh);
    }
  }

  update(distM: number, camera: Camera, terrain: Group) {
    const active = this.markers.filter((p) => Math.abs(p.distM - distM) <= 1500);
    const signature = active.map((p) => `${p.kind}:${p.distM}:${p.row}`).join('|');
    const terrainVersion = terrain.children.map((child) => child.id).join(',');
    if (signature !== this.signature || terrainVersion !== this.terrainVersion) {
      this.signature = signature;
      this.terrainVersion = terrainVersion;
      this.active = active;
      this.heights = [];
      terrain.updateMatrixWorld(true);
      for (const p of active) {
        this.ray.ray.origin.set(p.x, p.elevM + 1000, p.z);
        const hit = this.ray.intersectObjects(terrain.children, false)[0];
        // No floating fallback: wait for terrain before displaying this sign.
        this.heights.push(hit?.point.y ?? NaN);
      }
    }
    const counts = { food: 0, fuel: 0, lodging: 0, repair: 0 };
    let postCount = 0;
    this.active.forEach((p, index) => {
      const ground = this.heights[index];
      if (ground === undefined || !Number.isFinite(ground)) return;
      const obj = this.transform;
      obj.position.set(p.x, ground + 1.4, p.z);
      obj.quaternion.identity();
      obj.scale.set(1, 1, 1);
      obj.updateMatrix();
      this.posts.setMatrixAt(postCount++, obj.matrix);
      obj.position.y = ground + (p.large ? 3 : 2.8);
      const facing = Math.atan2(camera.position.x - p.x, camera.position.z - p.z);
      obj.position.x += Math.sin(facing) * 0.2;
      obj.position.z += Math.cos(facing) * 0.2;
      obj.rotation.set(0, Math.atan2(camera.position.x - p.x, camera.position.z - p.z), 0);
      obj.scale.setScalar(p.large ? 1.5 : 1.05);
      obj.updateMatrix();
      const mesh = this.boards.get(p.kind)!;
      const slot = counts[p.kind]++;
      mesh.setMatrixAt(slot, obj.matrix);
      const rows = mesh.geometry.getAttribute('atlasRow');
      rows.setX(slot, p.row);
      rows.needsUpdate = true;
    });
    this.count = postCount;
    this.posts.count = postCount;
    this.posts.instanceMatrix.needsUpdate = true;
    for (const [kind, mesh] of this.boards) {
      mesh.count = counts[kind];
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  dispose() {
    this.posts.geometry.dispose();
    this.posts.material.dispose();
    this.posts.dispose();
    for (const mesh of this.boards.values()) {
      mesh.geometry.dispose();
      mesh.material.dispose();
      mesh.dispose();
    }
    for (const texture of this.textures) texture.dispose();
    this.group.clear();
  }
}
