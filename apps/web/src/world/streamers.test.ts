import { afterEach, expect, it, vi } from 'vitest';
import { blockCoordOf, blockKey, tileKey, tilesWithinRadius } from '@phuot/shared';
import type { MeshData, Route, TerrainIndex, TerrainTile } from '@phuot/shared';
import { TerrainStreamer } from './streamers';

const cache = vi.hoisted(() => new Map<string, Map<string, TerrainTile>>());
vi.mock('./loader', () => ({
  TerrainCache: class {
    get(key: string) {
      return cache.get(key);
    }
    request() {}
    dispose() {}
  },
}));
const mesh: MeshData = {
  anchor: { x: 0, y: 0, z: 0 },
  positions: new Float32Array(0),
  normals: new Float32Array(0),
  indices: new Uint32Array(0),
  uvs: new Float32Array(0),
};
class WorkerStub {
  static current: WorkerStub | undefined;
  jobs: string[] = [];
  onmessage?: (event: { data: { key: string; mesh?: MeshData; error?: string } }) => void;
  constructor() {
    WorkerStub.current = this;
  }
  postMessage(message: { key?: string }) {
    if (message.key !== undefined) this.jobs.push(message.key);
  }
  finish() {
    for (const key of this.jobs.splice(0)) this.onmessage?.({ data: { key, mesh } });
  }
  terminate() {}
}
afterEach(() => {
  vi.unstubAllGlobals();
  cache.clear();
  WorkerStub.current = undefined;
});
function createStream() {
  vi.stubGlobal('Worker', WorkerStub);
  const route: Route = {
    schemaVersion: 1,
    id: 'route',
    name: 'Route',
    attribution: ['test'],
    generatedAt: '2026-01-01T00:00:00Z',
    origin: { lat: 0, lon: 0 },
    lengthM: 4000,
    stops: [],
    points: [0, 4000].map((x) => ({ x, y: 0, elevM: 0, distM: x, lat: 0, lon: 0 })),
  };
  for (const coord of tilesWithinRadius({ x: 1000, y: 0 }, 3500)) {
    const block = blockKey(blockCoordOf(coord));
    let tiles = cache.get(block);
    if (tiles === undefined) {
      tiles = new Map();
      cache.set(block, tiles);
    }
    tiles.set(tileKey(coord), { coord, heightsDm: new Int16Array(1089) });
  }
  const index: TerrainIndex = {
    schemaVersion: 1,
    routeId: 'route',
    tileSizeM: 512,
    gridSize: 33,
    radiusM: 1500,
    attribution: ['test'],
    blocks: [...cache.keys()],
  };
  const stream = new TerrainStreamer(route, index);
  const worker = WorkerStub.current;
  if (worker === undefined) throw new Error('Terrain worker was not constructed');
  return { stream, worker };
}

it('drains completed work after movement changes priority, even with a full worker queue', () => {
  const { stream, worker } = createStream();
  try {
    expect(stream.update(0)).toBe(false);
    expect(worker.jobs).toHaveLength(2);
    // Finish the old priorities only after the view has moved.
    stream.update(1000);
    worker.finish();
    let ready = false;
    for (let frame = 0; frame < 100; frame++) {
      ready = stream.update(1000);
      worker.finish();
      if (ready) break;
    }
    expect(ready).toBe(true);
    expect(stream.meshes.size).toBeGreaterThan(2);
  } finally {
    stream.dispose();
  }
});

it('surfaces worker failure messages without losing their type', () => {
  const { stream, worker } = createStream();
  try {
    stream.update(0);
    const key = worker.jobs[0];
    if (key === undefined) throw new Error('No terrain job was queued');
    worker.onmessage?.({ data: { key, error: 'Terrain mesh generation failed' } });
    expect(stream.error).toBeTypeOf('string');
    expect(stream.error).toBe('Terrain mesh generation failed');
    expect(stream.update(0)).toBe(false);
  } finally {
    stream.dispose();
  }
});
