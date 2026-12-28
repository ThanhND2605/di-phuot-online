import type { BufferGeometry } from 'three';

export interface SharedGeometry {
  readonly parts: readonly BufferGeometry[];
  /** Frees the shapes with their last user; further calls do nothing. */
  release(): void;
}

const inUse = new Map<string, { parts: readonly BufferGeometry[]; users: number }>();

/**
 * Shapes of the same description are built once for everybody who shows them. A person takes tens
 * of milliseconds to build, and the player alone appears on the road and again in every scene.
 * Whoever uses them must not change them.
 */
export function sharedGeometry(
  description: readonly unknown[],
  build: () => readonly BufferGeometry[],
): SharedGeometry {
  const key = JSON.stringify(description);
  let entry = inUse.get(key);
  if (!entry) {
    entry = { parts: build(), users: 0 };
    inUse.set(key, entry);
  }
  entry.users++;
  const held = entry;
  let released = false;
  return {
    parts: held.parts,
    release() {
      if (released) return;
      released = true;
      if (--held.users > 0) return;
      inUse.delete(key);
      for (const geometry of held.parts) geometry.dispose();
    },
  };
}
