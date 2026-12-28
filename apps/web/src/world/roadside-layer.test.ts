import { sampleRouteAt, TERRAIN_TILE_SIZE_M, tileCoordAt, tileKey } from '@phuot/shared';
import { haGiangNetwork, haGiangRoadside, seasonById } from '@phuot/content';
import {
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Vector3,
} from 'three';
import { describe, expect, it } from 'vitest';
import { createStoneLabelGeometry } from './roadside-models';
import { PLANT_CAPACITY, RoadsideLayer } from './RoadsideLayer';

const roadside = haGiangRoadside({ buildings: [], landmarks: [], signs: [] });
type Place = { x: number; y: number; headingRad: number; elevM: number };
/** A gentle slope through the road where the rider is. */
const groundAt = (at: Place) => (x: number, y: number) =>
  at.elevM + 0.05 * (x - at.x) - 0.03 * (y - at.y);

function placeAt(segmentId: string, distM: number): Place {
  const segment = haGiangNetwork.segments.find(({ id }) => id === segmentId)!;
  return sampleRouteAt(segment.points, distM);
}
function plain(at: Place) {
  const groundM = groundAt(at);
  const size = TERRAIN_TILE_SIZE_M;
  const meshes = new Map<string, Mesh<PlaneGeometry, MeshLambertMaterial>>();
  const centre = tileCoordAt(at);
  for (let ix = centre.ix - 1; ix <= centre.ix + 1; ix++)
    for (let iy = centre.iy - 1; iy <= centre.iy + 1; iy++) {
      const geometry = new PlaneGeometry(size, size, 8, 8).rotateX(-Math.PI / 2);
      const mesh = new Mesh(geometry, new MeshLambertMaterial());
      const [x, y] = [(ix + 0.5) * size, (iy + 0.5) * size];
      mesh.position.set(x, 0, -y);
      const positions = geometry.getAttribute('position');
      for (let i = 0; i < positions.count; i++)
        positions.setY(i, groundM(x + positions.getX(i), y - positions.getZ(i)));
      meshes.set(tileKey({ ix, iy }), mesh);
    }
  return { meshes };
}
function setup(
  at: Place,
  { detail = 1, season = seasonById('hoa-dao'), terrain = plain(at) } = {},
) {
  const layer = new RoadsideLayer(haGiangNetwork, roadside);
  const camera = new PerspectiveCamera(60, 16 / 9, 0.1, 3000);
  camera.position.set(at.x, at.elevM + 3, -at.y);
  camera.rotation.y = -at.headingRad;
  const run = (frames: number) => {
    for (let i = 0; i < frames; i++) layer.update({ dtS: 0.3, camera, terrain, season, detail });
  };
  const until = () => {
    for (let i = 0; i < 2000 && (i < 2 || layer.pending); i++) run(1);
    run(1);
  };
  return { layer, camera, run, until };
}
const instanced = (layer: RoadsideLayer) => {
  layer.group.updateMatrixWorld(true);
  const found: InstancedMesh[] = [];
  layer.group.traverse((child) => {
    if (child instanceof InstancedMesh) found.push(child);
  });
  return found;
};
const trianglesOf = (mesh: Mesh) =>
  (mesh.geometry.index?.count ?? mesh.geometry.getAttribute('position').count) / 3;
const OPEN_ROAD = placeAt('ha-giang', 45_000);
const BEND = placeAt('ha-giang', 118_180);

describe('RoadsideLayer', () => {
  it('stands every plant on the drawn ground beside the road', () => {
    const { layer, until } = setup(OPEN_ROAD);
    until();
    expect(layer.pending).toBe(0);
    expect(layer.counts.grass).toBeGreaterThan(100);
    expect(layer.counts.flower).toBeGreaterThan(30);
    const plants = instanced(layer).filter((mesh) => mesh.geometry.getAttribute('accent'));
    expect(plants).toHaveLength(3);
    const matrix = new Matrix4();
    const at = new Vector3();
    for (const mesh of plants)
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, matrix);
        at.setFromMatrixPosition(matrix.premultiply(mesh.matrixWorld));
        expect(Math.abs(at.y - groundAt(OPEN_ROAD)(at.x, -at.z))).toBeLessThan(0.05);
        expect(Math.hypot(at.x - OPEN_ROAD.x, at.z + OPEN_ROAD.y)).toBeLessThan(100);
      }
  });

  it('stays inside its drawing budget and thins out on slow machines', () => {
    const load = (place: Place, detail: number) => {
      const { layer, until } = setup(place, { detail });
      until();
      for (const kind of ['grass', 'flower', 'rock'] as const)
        expect(layer.counts[kind], kind).toBeLessThan(PLANT_CAPACITY[kind]);
      const sum = (meshes: InstancedMesh[]) =>
        meshes.reduce(
          (total, mesh) => total + trianglesOf(mesh) * mesh.count * (mesh.castShadow ? 2 : 1),
          0,
        );
      const all = instanced(layer);
      return {
        all: sum(all),
        plants: sum(all.filter((mesh) => mesh.geometry.getAttribute('accent'))),
      };
    };
    for (const place of [OPEN_ROAD, BEND]) {
      const full = load(place, 1);
      expect(full.all).toBeGreaterThan(5_000);
      expect(full.all).toBeLessThan(45_000);
      expect(load(place, 0.25).plants).toBeLessThan(full.plants * 0.7);
    }
  });

  it('waits for the ground instead of guessing a height', () => {
    const { layer, run } = setup(OPEN_ROAD, { terrain: { meshes: new Map() } });
    run(20);
    expect(layer.pending).toBeGreaterThan(0);
    expect(layer.counts.grass).toBe(0);
  });

  it('shows the town ahead to riders of both directions', () => {
    const stone = roadside.stones.find(
      ({ segmentId, side }) => segmentId === 'ha-giang' && side === 1,
    )!;
    const { layer, run } = setup(stone);
    run(1);
    expect(layer.counts.stone).toBeGreaterThan(0);
    const figure = layer.group.children.find(
      ({ position }) => Math.hypot(position.x - stone.x, position.z + stone.y) < 0.01,
    )!;
    figure.updateMatrixWorld(true);
    // The panel facing +Z carries the text for riders whose distance increases.
    const facing = new Vector3(0, 0, 1).transformDirection(figure.matrixWorld);
    const riding = new Vector3(Math.sin(stone.headingRad), 0, -Math.cos(stone.headingRad));
    expect(facing.dot(riding)).toBeLessThan(-0.95);
    const towardsRoad = new Vector3(-Math.cos(stone.headingRad), 0, -Math.sin(stone.headingRad));
    expect(facing.dot(towardsRoad)).toBeGreaterThan(0.1);
    // Both directions read left to right: u grows to the right of whoever looks at the panel.
    const label = createStoneLabelGeometry();
    const [position, normal, uv] = ['position', 'normal', 'uv'].map((name) =>
      label.getAttribute(name)!,
    );
    for (let i = 0; i < position!.count; i += 4)
      expect(
        (position!.getX(i + 1) - position!.getX(i)) *
          normal!.getZ(i) *
          (uv!.getX(i + 1) - uv!.getX(i)),
      ).toBeGreaterThan(0);
  });

  it('makes stones solid and leaves other obstacles in the list', () => {
    const { layer } = setup(OPEN_ROAD);
    const stone = roadside.stones[5]!;
    const other = { shape: 'circle', kind: 'tree', x: 0, y: 0, radiusM: 1 } as const;
    const near = layer.obstaclesNear(stone.x + 2, stone.y, 3, [other]);
    expect(near).toHaveLength(2);
    expect(near[0]).toBe(other);
    expect(near[1]).toMatchObject({ kind: 'rock', x: stone.x, y: stone.y });
    expect(layer.obstaclesNear(stone.x + 40, stone.y, 3, [other])).toEqual([other]);
  });

  it('sets marker posts along a sharp bend', () => {
    const { layer, until } = setup(BEND);
    until();
    expect(layer.counts.post).toBeGreaterThan(3);
  });
});
