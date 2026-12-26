import { haGiangNetwork } from '@phuot/content';
import { PerspectiveCamera } from 'three';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { RemoteRiders } from './RemoteRiders';

beforeEach(() => {
  const context = new Proxy(
    { measureText: () => ({ width: 30 }) },
    { get: (target, key) => Reflect.get(target, key) ?? (() => {}), set: () => true },
  );
  vi.stubGlobal('document', {
    createElement: () => ({ width: 0, height: 0, getContext: () => context }),
  });
});
afterEach(() => vi.unstubAllGlobals());

it('builds at most one newcomer per frame until the whole group is there', () => {
  const { id } = haGiangNetwork.segments[0]!;
  const remote = new RemoteRiders([]);
  const friends = Array.from({ length: 4 }, (_, i) => ({
    userId: `00000000-0000-4000-8000-00000000000${i}`,
    nickname: `Lan ${i}`,
    motion: { distM: 1000 + i * 10, lateralM: 1.6, speedMps: 8, leanRad: 0 },
  }));
  const self = { segmentId: id, distM: 1000, dir: 1 as const };
  const counts = Array.from({ length: 6 }, () => {
    remote.update(friends, haGiangNetwork, id, self, new PerspectiveCamera());
    return remote.count;
  });
  expect(counts).toEqual([1, 2, 3, 4, 4, 4]);
  remote.dispose();
});
