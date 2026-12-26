import { BoxGeometry } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { sharedGeometry } from './shared-geometry';

describe('sharedGeometry', () => {
  it('builds once for equal descriptions and frees with the last user', () => {
    const build = vi.fn(() => [new BoxGeometry(), new BoxGeometry()]);
    const first = sharedGeometry(['hat', { size: 1 }], build);
    const second = sharedGeometry(['hat', { size: 1 }], build);
    expect(build).toHaveBeenCalledTimes(1);
    expect(second.parts).toBe(first.parts);
    const freed = first.parts.map((geometry) => vi.spyOn(geometry, 'dispose'));

    first.release();
    // A careless second call must not take the shapes away from the other user.
    first.release();
    for (const spy of freed) expect(spy).not.toHaveBeenCalled();
    second.release();
    for (const spy of freed) expect(spy).toHaveBeenCalledTimes(1);
  });

  it('keeps different descriptions apart and builds anew after everybody left', () => {
    const build = vi.fn(() => [new BoxGeometry()]);
    const small = sharedGeometry(['hat', 1], build);
    const large = sharedGeometry(['hat', 2], build);
    expect(large.parts[0]).not.toBe(small.parts[0]);
    small.release();
    large.release();
    sharedGeometry(['hat', 1], build).release();
    expect(build).toHaveBeenCalledTimes(3);
  });
});
