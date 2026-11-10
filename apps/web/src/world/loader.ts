import { decodeTerrainPack, parseTerrainIndex, tileKey } from '@phuot/shared';
import type { TerrainTile } from '@phuot/shared';

// Eagerly collect URL strings only; binary packs still load on demand without JS wrappers.
const assets = import.meta.glob<string>('../../../../packages/content/terrain/ha-giang/*.bin', {
  eager: true,
  query: '?url&no-inline',
  import: 'default',
});

export async function loadWorld() {
  // Keep the large route and index outside the entry bundle without adding a dependency.
  const [route, index] = await Promise.all([
    import('@phuot/content'),
    import('../../../../packages/content/terrain/ha-giang/index.json'),
  ]);
  return { route: route.haGiangRoute, index: parseTerrainIndex(index.default) };
}

export class TerrainCache {
  private blocks = new Map<string, Map<string, TerrainTile>>();
  private pending = new Map<string, Promise<void>>();
  private controller = new AbortController();
  private failures = new Map<string, { attempts: number; retryAt: number; error: unknown }>();
  get error() {
    return this.failures.values().next().value?.error;
  }

  get(key: string) {
    const block = this.blocks.get(key);
    if (block) {
      this.blocks.delete(key);
      this.blocks.set(key, block);
    }
    return block;
  }

  request(key: string) {
    const failure = this.failures.get(key);
    // Retry transient failures at most twice, with backoff; a broken pack cannot spin forever.
    if (
      this.blocks.has(key) ||
      this.pending.has(key) ||
      this.pending.size >= 4 ||
      (failure && (failure.attempts >= 3 || Date.now() < failure.retryAt))
    )
      return;
    const job = this.load(key)
      .catch((error: unknown) => {
        if (!this.controller.signal.aborted) {
          const attempts = (failure?.attempts ?? 0) + 1;
          this.failures.set(key, { attempts, retryAt: Date.now() + attempts * 1000, error });
        }
      })
      .finally(() => this.pending.delete(key));
    this.pending.set(key, job);
  }

  private async load(key: string) {
    const asset = assets[`../../../../packages/content/terrain/ha-giang/${key}.bin`];
    if (!asset) throw new Error(`Missing terrain block: ${key}`);
    const response = await fetch(asset, { signal: this.controller.signal });
    if (!response.ok) throw new Error(`Terrain HTTP ${response.status}: ${key}`);
    const tiles = decodeTerrainPack(new Uint8Array(await response.arrayBuffer()));
    if (this.controller.signal.aborted) return;
    this.failures.delete(key);
    this.blocks.set(key, new Map(tiles.map((tile) => [tileKey(tile.coord), tile])));
    // 32 blocks hold at most 1.1 MB of decoded height samples, including the active window.
    while (this.blocks.size > 32) {
      const oldest = this.blocks.keys().next().value;
      if (oldest !== undefined) this.blocks.delete(oldest);
    }
  }

  dispose() {
    this.controller.abort();
    this.blocks.clear();
  }
}
