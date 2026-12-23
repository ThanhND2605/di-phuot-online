import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_CHARACTER_LOOK, HAIR_STYLES, HELMET_STYLES } from '@phuot/shared';
import { Mesh, type Object3D } from 'three';
import { RiderModel, TAXI_LOOK } from './RiderModel';
import { createKeepsakeModels } from './keepsake-models';

const worn = [
  'sticker-km-0',
  'sticker-cot-co',
  'moc-khoa-qua-con',
  'vong-tay-chi-mau',
  'khan-tho-cam',
  'non-la',
];
const count = (root: Object3D) => {
  let n = 0;
  root.traverse((o) => {
    if (o instanceof Mesh) n++;
  });
  return n;
};
const item = (rider: RiderModel, id: string) => {
  const result = rider.group.getObjectByName(id);
  if (!result) throw new Error(`Missing ${id}`);
  return result;
};

describe('keepsake attachments', () => {
  it('sanitizes unknown, duplicate, photo and conflicting head IDs without throwing', () => {
    const rider = new RiderModel();
    const before = count(rider.group);
    rider.setKeepsakes(['unknown', 'khung-anh-cu']);
    expect(count(rider.group)).toBe(before);
    rider.setKeepsakes([...worn, ...worn, 'hoa-cai-mu']);
    expect(rider.keepsakes).toEqual(worn);
    expect(count(rider.group) - before).toBe(6);
    const hat = item(rider, 'non-la');
    rider.setKeepsakes([...worn]);
    expect(item(rider, 'non-la')).toBe(hat);
    rider.dispose();
  });

  it('attaches each item to the correct moving frame and keeps it through look/pose changes', () => {
    const rider = new RiderModel();
    rider.setKeepsakes(worn);
    const wristParent = item(rider, 'vong-tay-chi-mau').parent;
    expect(item(rider, 'non-la').position.z).toBe(0.72);
    expect(item(rider, 'sticker-km-0').position.z).toBe(0.672);
    expect(item(rider, 'sticker-cot-co').position.x).toBe(0.247);
    expect(item(rider, 'moc-khoa-qua-con').position.z).toBe(0.54);
    expect(item(rider, 'khan-tho-cam').position.y).toBe(1.69);
    rider.setPose('vay-tay', 'standing');
    expect(item(rider, 'vong-tay-chi-mau').parent).not.toBe(wristParent);
    expect(item(rider, 'non-la').position.y).toBe(2.51);
    for (const gender of ['male', 'female'] as const)
      for (const hairId of HAIR_STYLES[gender]) {
        rider.setLook({ ...DEFAULT_CHARACTER_LOOK, gender, hairId });
        for (const id of worn) expect(item(rider, id).parent).not.toBeNull();
        expect(item(rider, 'non-la').position.y).toBe(2.51);
      }
    rider.setKeepsakes(['hoa-cai-mu']);
    for (const helmetId of HELMET_STYLES) {
      rider.setLook({ ...DEFAULT_CHARACTER_LOOK, helmetId });
      rider.setPose(null);
      expect(item(rider, 'hoa-cai-mu').position.x).toBe(0.37);
      rider.setPose(null, 'standing');
      expect(item(rider, 'hoa-cai-mu').parent).not.toBeNull();
    }
    rider.dispose();
  });

  it('retains the owner selection across repeated travel updates and live passenger changes', () => {
    const rider = new RiderModel();
    rider.setKeepsakes(['non-la']);
    rider.setTravelPose('passenger', DEFAULT_CHARACTER_LOOK, DEFAULT_CHARACTER_LOOK);
    rider.setTravelPose('passenger', DEFAULT_CHARACTER_LOOK, DEFAULT_CHARACTER_LOOK);
    expect(item(rider, 'non-la').position.z).toBe(0.72);
    rider.setKeepsakes(['hoa-cai-mu']);
    expect(rider.group.getObjectByName('non-la')).toBeUndefined();
    expect(item(rider, 'hoa-cai-mu').position.x).toBe(0.37);
    rider.setTravelPose('solo', DEFAULT_CHARACTER_LOOK);
    expect(rider.keepsakes).toEqual(['hoa-cai-mu']);
    rider.dispose();
  });

  it('releases every merged geometry and shared material on removal and disposal', () => {
    const models = createKeepsakeModels(worn);
    const releases: ReturnType<typeof vi.fn>[] = [];
    const materials = new Set();
    for (const root of models.items.values())
      root.traverse((o) => {
        if (!(o instanceof Mesh)) return;
        releases.push(vi.spyOn(o.geometry, 'dispose'));
        if (!Array.isArray(o.material) && !materials.has(o.material)) {
          materials.add(o.material);
          releases.push(vi.spyOn(o.material, 'dispose'));
        }
      });
    models.dispose();
    for (const release of releases) expect(release).toHaveBeenCalledTimes(1);
    const rider = new RiderModel();
    const baseline = count(rider.group);
    for (let i = 0; i < 20; i++) {
      rider.setKeepsakes(worn);
      const mesh = item(rider, 'non-la').children[0];
      if (!(mesh instanceof Mesh)) throw new Error('Missing mesh');
      const dispose = vi.spyOn(mesh.geometry, 'dispose');
      rider.setKeepsakes([]);
      expect(dispose).toHaveBeenCalledTimes(1);
      expect(count(rider.group)).toBe(baseline);
    }
    rider.dispose();
  });

  it('keeps each owner on their seat, gives the front rider stickers, and leaves taxi bare', () => {
    const rider = new RiderModel();
    const self = ['non-la', 'sticker-km-0'];
    const friend = ['hoa-cai-mu', 'sticker-cot-co'];
    rider.setTravelPose('driver', DEFAULT_CHARACTER_LOOK, DEFAULT_CHARACTER_LOOK, self, friend);
    expect(rider.keepsakes).toEqual(self);
    expect(item(rider, 'hoa-cai-mu').parent).not.toBe(item(rider, 'non-la').parent);
    expect(item(rider, 'sticker-cot-co').visible).toBe(false);
    rider.setTravelPose('passenger', DEFAULT_CHARACTER_LOOK, DEFAULT_CHARACTER_LOOK, self, friend);
    expect(rider.keepsakes).toEqual(friend);
    expect(item(rider, 'sticker-km-0').visible).toBe(false);
    rider.setTravelPose('support-ride', DEFAULT_CHARACTER_LOOK, undefined, self);
    expect(rider.look).toEqual(TAXI_LOOK);
    expect(rider.keepsakes).toEqual([]);
    expect(item(rider, 'non-la').position.z).toBe(0.72);
    expect(rider.group.getObjectByName('hoa-cai-mu')).toBeUndefined();
    rider.dispose();
  });
});
