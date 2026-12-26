import { sampleRouteAt, STANDING, TERRAIN_TILE_SIZE_M, tileCoordAt, tileKey } from '@phuot/shared';
import type { StandingSpot } from '@phuot/shared';
import { haGiangNetwork, haGiangQuestSpots } from '@phuot/content';
import { Box3, Mesh, MeshLambertMaterial, PlaneGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { QuestPeopleLayer, type QuestPeopleFrame } from './QuestPeopleLayer';
import { surfaceSamplerOf } from './SceneryLayer';

const SITES = { buildings: [], landmarks: [], signs: [] };
const spots = haGiangQuestSpots(SITES);
const spotOf = (id: string): StandingSpot => {
  const spot = spots.find((entry) => entry.id === id);
  if (!spot) throw new Error(`No spot for ${id}`);
  return spot;
};
/** On the centre line, right in front of the person. */
const inFrontOf = ({ x, y, headingRad }: StandingSpot, awayM: number = STANDING.lateralM) => ({
  x: x + Math.sin(headingRad) * awayM,
  y: y + Math.cos(headingRad) * awayM,
  headingRad: headingRad + Math.PI / 2,
  lateralM: 0,
  speedMps: 0,
});
const roadUnder = ({ segmentId, distM }: StandingSpot) =>
  sampleRouteAt(haGiangNetwork.segments.find(({ id }) => id === segmentId)!.points, distM).elevM;
/** Flat ground over the tiles round one place. */
function plainAt(at: { x: number; y: number }, elevM: number) {
  const meshes = new Map<string, Mesh<PlaneGeometry, MeshLambertMaterial>>();
  const size = TERRAIN_TILE_SIZE_M;
  const centre = tileCoordAt(at);
  for (let ix = centre.ix - 1; ix <= centre.ix + 1; ix++)
    for (let iy = centre.iy - 1; iy <= centre.iy + 1; iy++) {
      const mesh = new Mesh(
        new PlaneGeometry(size, size, 2, 2).rotateX(-Math.PI / 2),
        new MeshLambertMaterial(),
      );
      mesh.position.set((ix + 0.5) * size, elevM, -(iy + 0.5) * size);
      surfaceSamplerOf(mesh);
      meshes.set(tileKey({ ix, iy }), mesh);
    }
  return { meshes };
}
function setup(id: string, patch: Partial<QuestPeopleFrame> = {}) {
  const spot = spotOf(id);
  const layer = new QuestPeopleLayer(SITES);
  const frame: QuestPeopleFrame = {
    dtS: 0.05,
    rider: inFrontOf(spot),
    scene: { seasonId: 'lua-chin' },
    terrain: plainAt(spot, roadUnder(spot) - 0.4),
    ...patch,
  };
  const run = (frames: number, more: Partial<QuestPeopleFrame> = {}) => {
    for (let i = 0; i < frames; i++) layer.update({ ...frame, ...more });
  };
  return { layer, spot, run };
}
const shown = (layer: QuestPeopleLayer) => layer.group.children.filter((child) => child.visible);

describe('people with quests beside the road', () => {
  it('stand on the ground at their place and face the road', () => {
    const { layer, spot, run } = setup('mat-ong-dau-mua');
    run(4);
    expect(layer.count).toBe(1);
    const [person] = shown(layer);
    expect(person?.position.x).toBeCloseTo(spot.x, 6);
    expect(person?.position.z).toBeCloseTo(-spot.y, 6);
    expect(person?.position.y).toBeCloseTo(roadUnder(spot) - 0.4, 6);
    expect(person?.rotation.y).toBeCloseTo(-spot.headingRad, 6);
  });

  it('stand level with a road on a high bank, on a ledge that reaches the ground', () => {
    const spot = spotOf('mat-ong-dau-mua');
    const { layer, run } = setup('mat-ong-dau-mua', {
      terrain: plainAt(spot, roadUnder(spot) - 5),
    });
    run(4);
    const [person, ledge] = shown(layer);
    expect(Math.abs(person!.position.y - roadUnder(spot))).toBeLessThan(0.2);
    const box = new Box3().setFromObject(ledge!);
    expect(box.min.y).toBeLessThan(roadUnder(spot) - 5);
    expect(box.max.y).toBeCloseTo(person!.position.y, 6);
  });

  it('share a stop: three wait at Yên Minh, two at Đồng Văn', () => {
    const yenMinh = setup('chin-khuc-cua');
    yenMinh.run(6);
    expect(yenMinh.layer.count).toBe(3);
    const dongVan = setup('loi-nhan-ben-song');
    dongVan.run(6);
    expect(dongVan.layer.count).toBe(2);
  });

  it('are made one per frame, before anybody can see them', () => {
    const spot = spotOf('chin-khuc-cua');
    const { layer, run } = setup('chin-khuc-cua', { rider: inFrontOf(spot, 250) });
    run(1);
    expect(layer.group.children).toHaveLength(1);
    run(5);
    expect(layer.group.children).toHaveLength(3);
    expect(layer.count).toBe(0);
  });

  it('bring the seeds only while buckwheat is in season', () => {
    const { layer, run } = setup('hat-giong-tam-giac-mach');
    run(4);
    expect(layer.count).toBe(0);
    run(4, { scene: { seasonId: 'tam-giac-mach' } });
    expect(layer.count).toBe(1);
    run(1);
    expect(layer.count).toBe(0);
  });

  it('wait for the ground, hide during cutscenes and leave when the rider is gone', () => {
    const { layer, spot, run } = setup('mat-ong-dau-mua');
    run(3, { terrain: { meshes: new Map() } });
    expect(layer.count).toBe(0);
    run(3);
    expect(layer.count).toBe(1);
    run(1, { hidden: true });
    expect([layer.count, layer.group.visible]).toEqual([0, false]);
    run(1, { rider: inFrontOf(spot, 600) });
    expect(layer.group.children).toHaveLength(0);
  });

  it('stay put for a bike on the asphalt but jump away from one that leaves the road', () => {
    const { layer, spot, run } = setup('mat-ong-dau-mua');
    run(3, { rider: { ...inFrontOf(spot), speedMps: 15 } });
    expect(shown(layer)[0]?.position.x).toBeCloseTo(spot.x, 6);

    // Straight at the person across the verge.
    const at = (awayM: number) => ({
      ...inFrontOf(spot, awayM),
      headingRad: spot.headingRad + Math.PI,
      lateralM: 5,
      speedMps: 4,
    });
    for (let awayM = 8; awayM > -3; awayM -= 0.4) {
      run(1, { rider: at(awayM), riddenFrom: at(awayM + 0.4) });
      const person = shown(layer)[0]!;
      const gapM = Math.hypot(person.position.x - at(awayM).x, -person.position.z - at(awayM).y);
      expect(gapM).toBeGreaterThan(1);
    }
  });

  it('keep the busiest stop light enough to draw', () => {
    const { layer, run } = setup('chin-khuc-cua');
    run(6);
    let triangles = 0;
    let meshes = 0;
    layer.group.traverse((child) => {
      if (!(child instanceof Mesh)) return;
      meshes++;
      const { index, attributes } = child.geometry;
      triangles += (index?.count ?? attributes.position.count) / 3;
    });
    expect(meshes).toBeLessThanOrEqual(15);
    expect(triangles).toBeLessThan(25_000);
  });
});
