import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  characterColorHex,
  fallbackLook,
  type CharacterLook,
  type NetworkSegment,
  type RoadNetwork,
} from '@phuot/shared';
import { PerspectiveCamera } from 'three';
import { RiderModel } from '../ride/RiderModel';
import { RemoteRiders, friendLook, friendColor } from './RemoteRiders';

function segment(id: string, x: number, y: number): NetworkSegment {
  return {
    id,
    name: id,
    lengthM: 5000,
    stops: [],
    points: [0, 5000].map((distM) => ({
      distM,
      x,
      y: y + distM,
      elevM: distM / 10,
      lat: 23,
      lon: 105,
    })),
  };
}
const network: RoadNetwork = {
  schemaVersion: 1,
  id: 'test-network',
  name: 'Network',
  attribution: ['OSM'],
  generatedAt: '2026-11-25T00:00:00Z',
  origin: { lat: 23, lon: 105 },
  segments: [segment('main', 0, 0), segment('near', 100, -2000), segment('far', 1600, -2000)],
  junctions: [],
};
const motion = { distM: 1000, lateralM: 0, speedMps: 10, leanRad: 0 };
const self = { segmentId: 'main', distM: 1000, dir: 1 as const };

const userId = '00000000-0000-4000-8000-000000000003';
const look: CharacterLook = {
  gender: 'female',
  hairId: 'twin-buns',
  helmetId: 'half',
  shirtColor: 'pink',
  pantsColor: 'sky',
  helmetColor: 'lemon',
};
const changed: CharacterLook = { ...look, hairId: 'long', shirtColor: 'mint' };

beforeEach(() => {
  const ctx = {
    clearRect: vi.fn(),
    beginPath: vi.fn(),
    roundRect: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    strokeText: vi.fn(),
    fillText: vi.fn(),
    measureText: (value: string) => ({ width: value.length * 30 }),
  };
  vi.stubGlobal('document', {
    createElement: () => ({ width: 0, height: 0, getContext: () => ctx }),
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function scene() {
  const remote = new RemoteRiders([]);
  const camera = new PerspectiveCamera();
  // Capture real models through their public update method, without accessing private maps.
  const riders: RiderModel[] = [];
  const update = RiderModel.prototype.update;
  vi.spyOn(RiderModel.prototype, 'update').mockImplementation(function (this: RiderModel, ...args) {
    riders.push(this);
    return update.apply(this, args);
  });
  return {
    remote,
    riders,
    update: (value?: CharacterLook) =>
      remote.update(
        [{ userId, nickname: 'Lan', motion, ...(value === undefined ? {} : { look: value }) }],
        network,
        'main',
        self,
        camera,
      ),
  };
}

describe('friend appearance acceptance', () => {
  it('friendLook returns supplied appearance and legacy fallback', () => {
    expect(friendLook({ userId, look })).toEqual(look);
    expect(friendLook({ userId })).toEqual(fallbackLook(userId));
  });
  it('friendColor returns the exact shirt hex for supplied look and fallback', () => {
    const fallback = fallbackLook(userId);
    expect(characterColorHex(look.shirtColor)).toBe('#f5b5ce');
    expect(friendColor({ userId, look })).toBe('#f5b5ce');
    expect(friendColor({ userId })).toBe(characterColorHex(fallback.shirtColor));
    expect(friendColor({ userId })).toBe('#a5d9c2');
  });
  it('creates a real rider with the friend look', () => {
    const { remote, riders, update } = scene();
    try {
      update(look);
      const rider = riders[0];
      if (rider === undefined) throw new Error('Missing visible rider');
      expect(remote.count).toBe(1);
      expect(rider.look).toEqual(look);
    } finally {
      remote.dispose();
    }
  });
  it('changes appearance on the same rider and group without recreating the model', () => {
    const { remote, riders, update } = scene();
    try {
      update(look);
      const before = riders[0];
      const group = remote.group.children[0];
      if (before === undefined || group === undefined) throw new Error('Missing initial model');
      const dispose = vi.spyOn(before, 'dispose');
      update(changed);
      update({ ...changed });
      expect(riders).toHaveLength(3);
      expect(riders[1]).toBe(before);
      expect(riders[2]).toBe(before);
      expect(remote.group.children).toEqual([group]);
      expect(before.group).toBe(group);
      expect(dispose).toHaveBeenCalledTimes(0);
      expect(before.look).toEqual(changed);
      remote.dispose();
      expect(dispose).toHaveBeenCalledTimes(1);
      expect(remote.group.children).toHaveLength(0);
    } finally {
      remote.dispose();
    }
  });
  it('creates legacy friends with fallbackLook(userId)', () => {
    const { remote, riders, update } = scene();
    try {
      update();
      const rider = riders[0];
      if (rider === undefined) throw new Error('Missing legacy rider');
      expect(rider.look).toEqual(fallbackLook(userId));
    } finally {
      remote.dispose();
    }
  });
});
