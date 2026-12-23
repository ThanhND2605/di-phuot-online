import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type NetworkSegment, type RoadNetwork } from '@phuot/shared';
import { PerspectiveCamera } from 'three';
import { RiderModel } from '../ride/RiderModel';
import { RemoteRiders } from './RemoteRiders';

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
    update: (keepsakes?: string[]) =>
      remote.update(
        [{ userId, nickname: 'Lan', motion, keepsakes }],
        network,
        'main',
        self,
        camera,
      ),
  };
}

describe('remote keepsakes', () => {
  it('accepts legacy absence, applies presence changes on the same rider, and removes items', () => {
    const { remote, riders, update } = scene();
    try {
      update();
      const rider = riders[0]!;
      expect(rider.keepsakes).toEqual([]);
      update(['non-la']);
      expect(riders[1]).toBe(rider);
      expect(rider.group.getObjectByName('non-la')?.children).toHaveLength(1);
      update(['hoa-cai-mu']);
      expect(rider.group.getObjectByName('non-la')).toBeUndefined();
      expect(JSON.parse(remote.friendKeepsakes)).toEqual([{ userId, keepsakes: ['hoa-cai-mu'] }]);
      update();
      expect(rider.keepsakes).toEqual([]);
      expect(rider.group.getObjectByName('hoa-cai-mu')).toBeUndefined();
    } finally {
      remote.dispose();
    }
  });
});
