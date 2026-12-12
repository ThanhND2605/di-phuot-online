import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_CHARACTER_LOOK,
  HAIR_STYLES,
  HELMET_STYLES,
  characterColorHex,
} from '@phuot/shared';
import { BufferGeometry, Mesh, MeshLambertMaterial } from 'three';
import { RiderModel } from './RiderModel';
import { createRiderHead } from './rider-look';
import { crashPose } from './crash-animation';

function resources(rider: RiderModel) {
  const geometries = new Set<BufferGeometry>();
  const materials = new Set<MeshLambertMaterial>();
  let meshes = 0;
  rider.group.traverse((node) => {
    if (node instanceof Mesh) {
      meshes++;
      geometries.add(node.geometry);
      if (node.material instanceof MeshLambertMaterial) materials.add(node.material);
    }
  });
  return { geometries, materials, meshes };
}

describe('procedural rider', () => {
  for (const gender of ['male', 'female'] as const)
    for (const hairId of HAIR_STYLES[gender])
      for (const helmetId of HELMET_STYLES) {
        it(`${gender}/${hairId}/${helmetId} owns only the chosen hair and respects stance`, () => {
          const look = { ...DEFAULT_CHARACTER_LOOK, gender, hairId, helmetId };
          const rider = new RiderModel(undefined, look);
          expect(rider.look).toEqual(look);
          expect(resources(rider).meshes).toBeLessThanOrEqual(54);
          const helmet = rider.group.getObjectByName('helmet');
          const full = rider.group.getObjectByName(`hair-full-${hairId}`);
          const tucked = rider.group.getObjectByName(`hair-tucked-${hairId}`);
          if (!helmet || !full || !tucked) throw new Error('Missing head groups');
          expect(helmet.visible).toBe(true);
          expect(full.visible).toBe(false);
          rider.setPose(null, 'standing');
          expect(helmet.visible).toBe(false);
          expect(full.visible).toBe(true);
          expect(tucked.visible).toBe(false);
          rider.applyCrash(crashPose('heavy', 0.5));
          expect(helmet.visible).toBe(true);
          expect(full.visible).toBe(false);
          rider.dispose();
        });
      }
  it('repeated changes release old buffers and final disposal releases live buffers', () => {
    const rider = new RiderModel();
    const allocated = new Map<BufferGeometry | MeshLambertMaterial, ReturnType<typeof vi.spyOn>>();
    for (let i = 0; i < 10; i++) {
      const current = resources(rider);
      for (const resource of [...current.geometries, ...current.materials]) {
        if (!allocated.has(resource)) allocated.set(resource, vi.spyOn(resource, 'dispose'));
      }
      rider.setLook({ ...DEFAULT_CHARACTER_LOOK, hairId: HAIR_STYLES.male[i % 4]! });
      expect(resources(rider).geometries.size).toBe(9);
    }
    rider.dispose();
    for (const spy of allocated.values()) expect(spy).toHaveBeenCalledTimes(1);
  });
  it('rejects hair from another gender', () => {
    expect(() => createRiderHead({ ...DEFAULT_CHARACTER_LOOK, hairId: 'long' })).toThrow(
      RangeError,
    );
  });
  it('defaults, recolours, retains bike and disposes each owned resource exactly once', () => {
    const rider = new RiderModel();
    expect(rider.look).toEqual(DEFAULT_CHARACTER_LOOK);
    const bike = rider.group.children[0];
    const before = resources(rider);
    const spies = new Map(
      [...before.geometries, ...before.materials].map((r) => [r, vi.spyOn(r, 'dispose')]),
    );
    rider.setPose('chu-v', 'standing');
    rider.setLook({
      ...DEFAULT_CHARACTER_LOOK,
      gender: 'female',
      hairId: 'long',
      shirtColor: 'pink',
      pantsColor: 'mint',
      helmetColor: 'lavender',
    });
    expect(rider.group.children[0]).toBe(bike);
    expect(rider.standing).toBe(true);
    const after = resources(rider);
    const colors = [...after.materials].map((m) => `#${m.color.getHexString()}`);
    for (const color of ['pink', 'mint', 'lavender'] as const)
      expect(colors).toContain(characterColorHex(color));
    for (const [resource, spy] of spies)
      expect(spy).toHaveBeenCalledTimes(
        after.geometries.has(resource as BufferGeometry) ||
          after.materials.has(resource as MeshLambertMaterial)
          ? 0
          : 1,
      );
    rider.dispose();
    for (const spy of spies.values()) expect(spy).toHaveBeenCalledTimes(1);
  });
});
