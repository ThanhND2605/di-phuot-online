import { bikes } from '@phuot/content';
import { DEFAULT_CHARACTER_LOOK } from '@phuot/shared';
import { Box3, Mesh, Vector3 } from 'three';
import type { Object3D } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { BIKE_SEATS, BikeModel, isBikeKind, type BikeKind } from './bike-model';
import { RiderModel } from './RiderModel';

const KINDS: readonly BikeKind[] = ['wave', 'exciter', 'xr150'];
const meshesOf = (root: Object3D) => {
  const meshes: Mesh[] = [];
  root.traverse((node) => {
    if (node instanceof Mesh) meshes.push(node);
  });
  return meshes;
};
const trianglesOf = (root: Object3D) =>
  meshesOf(root).reduce(
    (sum, { geometry }) =>
      sum + (geometry.index?.count ?? geometry.getAttribute('position').count) / 3,
    0,
  );
const boundsOf = (bike: BikeModel) => {
  bike.group.updateMatrixWorld(true);
  return new Box3().setFromObject(bike.group, true);
};

describe('bikes of the rental shops', () => {
  it('has a model for every bike in the content, and for nothing else', () => {
    expect(bikes.map(({ id }) => id).filter(isBikeKind)).toHaveLength(bikes.length);
    for (const id of ['', 'vespa', 'toString']) expect(isBikeKind(id)).toBe(false);
  });

  it.each(KINDS)('%s stands on its wheels and keeps the size riders are used to', (kind) => {
    const bike = new BikeModel({ kind });
    const { min, max } = boundsOf(bike);
    expect(Math.abs(min.y)).toBeLessThan(0.02);
    expect(max.y).toBeGreaterThan(1.6);
    expect(max.y).toBeLessThan(1.95);
    expect(max.z - min.z).toBeGreaterThan(1.9);
    expect(max.z - min.z).toBeLessThan(2.4);
    for (const x of [-min.x, max.x]) expect(x).toBeLessThan(0.7);
    expect(meshesOf(bike.group)).toHaveLength(4);
    bike.roll(0.7);
    expect(Math.abs(boundsOf(bike).min.y)).toBeLessThan(0.03);
    bike.dispose();
  });

  it.each(KINDS)('%s has a seat under the rider and grips in the hands', (kind) => {
    const bike = new BikeModel({ kind });
    bike.group.updateMatrixWorld(true);
    const near = (point: Vector3, reachM: number) => {
      const vertex = new Vector3();
      return meshesOf(bike.group).some((mesh) => {
        const position = mesh.geometry.getAttribute('position');
        for (let i = 0; i < position.count; i++)
          if (
            vertex
              .fromBufferAttribute(position, i)
              .applyMatrix4(mesh.matrixWorld)
              .distanceTo(point) < reachM
          )
            return true;
        return false;
      });
    };
    expect(near(BIKE_SEATS.rider.seat, 0.14)).toBe(true);
    expect(near(BIKE_SEATS.pillion.seat, 0.14)).toBe(true);
    for (const point of [
      ...BIKE_SEATS.rider.grips,
      ...BIKE_SEATS.rider.pegs,
      ...BIKE_SEATS.pillion.pegs,
    ])
      expect(near(point, 0.12)).toBe(true);
    bike.dispose();
  });

  it('looks different for each kind and costs no more than the first one', () => {
    const counts = KINDS.map((kind) => {
      const bike = new BikeModel({ kind, fineness: 0.7 });
      const count = trianglesOf(bike.group);
      bike.dispose();
      return count;
    });
    expect(new Set(counts).size).toBe(KINDS.length);
    expect(Math.max(...counts)).toBeLessThanOrEqual(counts[0]!);
  });
});

describe('changing the bike of a rider', () => {
  it('replaces only the bike and frees it once', () => {
    const rider = new RiderModel(undefined, DEFAULT_CHARACTER_LOOK, { fineness: 0.35 });
    rider.setKeepsakes(['sticker-cot-co']);
    const lean = rider.group.children[0]!;
    const bikeBefore = lean.children[0]!;
    const spies = new Map(
      meshesOf(bikeBefore).map(({ geometry }) => [geometry, vi.spyOn(geometry, 'dispose')]),
    );
    const personBefore = rider.group.children[1]!.children[0];
    const stickersBefore = meshesOf(bikeBefore).length - 4;
    expect(stickersBefore).toBeGreaterThan(0);

    rider.setBike('wave');
    expect(lean.children[0]).toBe(bikeBefore);
    rider.setBike('xr150');
    expect(rider.bikeId).toBe('xr150');
    expect(lean.children).toHaveLength(1);
    expect(lean.children[0]).not.toBe(bikeBefore);
    // Stickers move over to the new bike.
    expect(meshesOf(lean).length - 4).toBe(stickersBefore);
    expect(rider.group.children[1]!.children[0]).toBe(personBefore);
    const kept = new Set(meshesOf(lean).map(({ geometry }) => geometry));
    const gone = [...spies].filter(([geometry]) => !kept.has(geometry));
    // Frame, steering and one shape for both wheels.
    expect(gone).toHaveLength(3);
    for (const [geometry, spy] of spies)
      expect(spy).toHaveBeenCalledTimes(kept.has(geometry) ? 0 : 1);
    rider.dispose();
    for (const [, spy] of spies) expect(spy).toHaveBeenCalledTimes(1);
  });

  it('leaves somebody without a bike without one', () => {
    const rider = new RiderModel(undefined, DEFAULT_CHARACTER_LOOK, {
      fineness: 0.35,
      bike: false,
    });
    rider.setBike('exciter');
    expect(rider.bikeId).toBe('wave');
    expect(rider.group.children[0]!.children).toHaveLength(0);
    rider.dispose();
  });
});
