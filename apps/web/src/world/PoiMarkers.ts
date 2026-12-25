import { createLocalProjection, POI_KINDS, poiSegmentId, sampleRouteAt } from '@phuot/shared';
import type { NetPos, NetworkSegment, Poi, PoiKind, RoadNetwork, RouteStop } from '@phuot/shared';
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
import { getLocale, subscribe, type Locale } from '../i18n/locale-store';
import { placeName } from '../i18n/place-name';
import type { PoiBuildingPlacement } from '@phuot/shared';
import { buildingSign } from './PoiBuildingLayer';
import { TERRAIN_CARVE } from './terrain-config';
import { ToonMaterial } from '../look/toon';

const colors: Record<PoiKind, string> = {
  food: '#ffc49e',
  fuel: '#a8dbf4',
  lodging: '#d9c2f0',
  repair: '#b1e8cf',
};
const icons: Record<PoiKind, string> = { food: '🍜', fuel: '⛽', lodging: '🛏', repair: '🔧' };
type Marker = {
  id: string;
  segmentId: string;
  distM: number;
  x: number;
  z: number;
  elevM: number;
  kind: PoiKind;
  row: number;
  large: boolean;
  scale?: number;
};

/** Build signs without a canvas so placement and selection share the same tested data. */
export function buildPoiMarkers(
  network: RoadNetwork,
  mainSegmentId: string,
  pois: readonly Poi[],
  placements: readonly PoiBuildingPlacement[] = [],
): Marker[] {
  const projection = createLocalProjection(network.origin);
  const buildings = new Map(placements.map((p) => [p.poiId, p]));
  let row = 0;
  return network.segments.flatMap((segment) => {
    const entries = [
      // POI distances belong to their segment; legacy POIs default to the main road.
      ...pois
        .filter((p) => poiSegmentId(p, mainSegmentId) === segment.id)
        .map((p) => ({ ...p, large: false, row: 0 })),
      ...segment.stops.map((p) => ({ ...p, kind: 'lodging' as const, large: true, row: ++row })),
    ];
    const occupied: { distM: number; side: number }[] = [];
    return entries.map((p) => {
      const point = sampleRouteAt(segment.points, p.distM);
      const local = projection.toLocal(p);
      const rightX = Math.cos(point.headingRad);
      const rightY = -Math.sin(point.headingRad);
      const side = (local.x - point.x) * rightX + (local.y - point.y) * rightY < 0 ? -1 : 1;
      // Separate colocated destinations along the shoulder so boards do not hide one another.
      let displayDistM = p.distM;
      while (
        occupied.some((other) => other.side === side && Math.abs(other.distM - displayDistM) < 5)
      ) {
        displayDistM += p.distM > segment.lengthM - 50 ? -5 : 5;
      }
      occupied.push({ distM: displayDistM, side });
      const display = sampleRouteAt(segment.points, displayDistM);
      const displayRightX = Math.cos(display.headingRad);
      const displayRightY = -Math.sin(display.headingRad);
      // Keep the complete board outside the asphalt, on the carved shoulder.
      const offset = side * (TERRAIN_CARVE.halfWidthM + 2.1);
      return {
        id: p.id,
        segmentId: segment.id,
        distM: p.distM,
        x: display.x + displayRightX * offset,
        z: -(display.y + displayRightY * offset),
        elevM: display.elevM,
        kind: p.kind,
        row: p.row,
        large: p.large,
        ...(!p.large && buildings.has(p.id) ? buildingSign(buildings.get(p.id)!) : {}),
      };
    });
  });
}

/** Local distances are comparable only on the same segment; nearby roads use world XY. */
export function isPoiMarkerActive(
  marker: Pick<Marker, 'segmentId' | 'distM' | 'x' | 'z'>,
  position: NetPos,
  point: { x: number; y: number },
): boolean {
  if (marker.segmentId === position.segmentId)
    return Math.abs(marker.distM - position.distM) <= 1500;
  const dx = marker.x - point.x;
  const dy = -marker.z - point.y;
  return dx * dx + dy * dy <= 1500 * 1500;
}

function drawSignTexture(kind: PoiKind, names: readonly string[]): CanvasTexture {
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
  return texture;
}

/** Four board batches plus one rounded wooden post batch, including network stops. */
export class PoiMarkers {
  readonly group = new Group();
  private readonly markers: Marker[];
  private readonly boards = new Map<PoiKind, InstancedMesh<CircleGeometry, MeshBasicMaterial>>();
  /** Boards standing on their own: a sign in front of a building belongs to that building. */
  readonly standaloneSigns: readonly { x: number; y: number }[];
  private readonly posts: InstancedMesh<CapsuleGeometry, MeshLambertMaterial>;
  private readonly textures = new Map<PoiKind, CanvasTexture>();
  private readonly stops: readonly RouteStop[];
  private locale = getLocale();
  private readonly unsubscribe: () => void;
  private readonly telemetry: HTMLElement | null | undefined;
  private readonly transform = new Object3D();
  private readonly ray = new Raycaster(new Vector3(), new Vector3(0, -1, 0));
  private active: Marker[] = [];
  private heights: number[] = [];
  private readonly selected: Marker[] = [];
  private readonly segments: Map<string, NetworkSegment>;
  private terrainVersion = '';
  count = 0;

  constructor(
    network: RoadNetwork,
    poiSegmentId: string,
    pois: readonly Poi[],
    telemetry?: HTMLElement | null,
    placements: readonly PoiBuildingPlacement[] = [],
  ) {
    this.telemetry = telemetry;
    this.stops = network.segments.flatMap((segment) => segment.stops);
    this.segments = new Map(network.segments.map((segment) => [segment.id, segment]));
    this.markers = buildPoiMarkers(network, poiSegmentId, pois, placements);
    const built = new Set(placements.map((placement) => placement.poiId));
    this.standaloneSigns = this.markers
      .filter((marker) => marker.large || !built.has(marker.id))
      .map(({ x, z }) => ({ x, y: -z }));
    this.posts = new InstancedMesh(
      new CapsuleGeometry(0.16, 2.7, 4, 8),
      new ToonMaterial({ color: '#bd9470' }),
      this.markers.length,
    );
    this.posts.count = 0;
    this.posts.frustumCulled = false;
    this.group.add(this.posts);
    for (const kind of POI_KINDS) {
      const names =
        kind === 'lodging' ? ['', ...this.stops.map((stop) => placeName(stop, this.locale))] : [''];
      const texture = drawSignTexture(kind, names);
      this.textures.set(kind, texture);
      const geometry = new CircleGeometry(1, 32);
      geometry.setAttribute(
        'atlasRow',
        new InstancedBufferAttribute(new Float32Array(this.markers.length), 1),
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
      const mesh = new InstancedMesh(geometry, material, this.markers.length);
      mesh.count = 0;
      mesh.frustumCulled = false;
      this.boards.set(kind, mesh);
      this.group.add(mesh);
    }
    this.publishLocale();
    this.unsubscribe = subscribe(() => this.updateLocale(getLocale()));
  }

  private publishLocale() {
    if (this.telemetry) this.telemetry.dataset.poiSignLocale = this.locale;
  }

  private updateLocale(locale: Locale) {
    if (locale === this.locale) return;
    // Only the stop atlas contains names: replace it on locale changes, never per frame.
    // Keep batches/geometry intact and release the old GPU texture immediately.
    const texture = drawSignTexture('lodging', [
      '',
      ...this.stops.map((stop) => placeName(stop, locale)),
    ]);
    this.boards.get('lodging')!.material.map = texture;
    this.textures.get('lodging')!.dispose();
    this.textures.set('lodging', texture);
    this.locale = locale;
    this.publishLocale();
  }

  update(position: NetPos, camera: Camera, terrain: Group) {
    const segment = this.segments.get(position.segmentId)!;
    const point = sampleRouteAt(segment.points, position.distM);
    // Reuse selection storage: unchanged visibility must not allocate arrays every frame.
    const active = this.selected;
    active.length = 0;
    for (const marker of this.markers) {
      if (isPoiMarkerActive(marker, position, point)) active.push(marker);
    }
    let changed = active.length !== this.active.length;
    for (let i = 0; !changed && i < active.length; i++) changed = active[i] !== this.active[i];
    const terrainVersion = terrain.children.map((child) => child.id).join(',');
    if (changed || terrainVersion !== this.terrainVersion) {
      this.terrainVersion = terrainVersion;
      this.active.length = 0;
      for (const marker of active) this.active.push(marker);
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
      obj.position.set(p.x, ground + 1.4 * (p.scale ?? 1), p.z);
      obj.quaternion.identity();
      obj.scale.setScalar(p.scale ?? 1);
      obj.updateMatrix();
      this.posts.setMatrixAt(postCount++, obj.matrix);
      obj.position.y = ground + (p.large ? 3 : 2.8) * (p.scale ?? 1);
      const facing = Math.atan2(camera.position.x - p.x, camera.position.z - p.z);
      obj.position.x += Math.sin(facing) * 0.2;
      obj.position.z += Math.cos(facing) * 0.2;
      obj.rotation.set(0, Math.atan2(camera.position.x - p.x, camera.position.z - p.z), 0);
      obj.scale.setScalar((p.large ? 1.5 : 1.05) * (p.scale ?? 1));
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
    this.unsubscribe();
    this.posts.geometry.dispose();
    this.posts.material.dispose();
    this.posts.dispose();
    for (const mesh of this.boards.values()) {
      mesh.geometry.dispose();
      mesh.material.dispose();
      mesh.dispose();
    }
    for (const texture of this.textures.values()) texture.dispose();
    this.group.clear();
  }
}
