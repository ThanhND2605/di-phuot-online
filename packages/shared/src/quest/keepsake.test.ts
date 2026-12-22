import { describe, expect, it } from 'vitest';
import { KEEPSAKE_KINDS, parseKeepsakes } from '@phuot/shared';

describe('parseKeepsakes', () => {
  it('accepts every kind and an empty collection', () => {
    const data = KEEPSAKE_KINDS.map((kind) => ({ id: kind, kind }));
    expect(parseKeepsakes(data)).toEqual(data);
    expect(parseKeepsakes([])).toEqual([]);
  });
  it.each([
    { data: null, path: '' },
    { data: [{}], path: '0.id' },
    { data: [{ id: 1, kind: 'head' }], path: '0.id' },
    ...['', 'Bad-id', 'a_b', '-a', 'a-', 'a--b', ' a'].map((id) => ({
      data: [{ id, kind: 'head' }],
      path: '0.id',
    })),
    { data: [{ id: 'a' }], path: '0.kind' },
    { data: [{ id: 'a', kind: 'hat' }], path: '0.kind' },
    { data: [{ id: 'a', kind: 'head', extra: true }], path: '0.extra' },
    {
      data: [
        { id: 'a', kind: 'head' },
        { id: 'a', kind: 'neck' },
      ],
      path: '1.id',
    },
  ])('rejects invalid data at $path', ({ data, path }) => {
    expect(() => parseKeepsakes(data)).toThrow('Invalid keepsakes:');
    expect(() => parseKeepsakes(data)).toThrow(`${path}:`);
  });
});
