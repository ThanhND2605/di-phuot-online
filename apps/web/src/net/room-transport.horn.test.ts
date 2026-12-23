import { describe, expect, it } from 'vitest';
import { isRoomSignal, type SignalKind } from './room-transport';

const kinds = ['horn', 'chat', 'photo', 'pose', 'tandem'] as const satisfies readonly SignalKind[];
describe('horn transport envelope acceptance (SPEC §8.1)', () => {
  it.each(kinds)(
    'accepts %s with opaque data (payload validation belongs to the consumer)',
    (kind) => {
      for (const data of [{ arbitrary: ['payload'] }, null, undefined, 0, 'sound']) {
        expect(isRoomSignal({ kind, data })).toBe(true);
      }
    },
  );

  it.each(kinds)('rejects %s when data is absent or inherited', (kind) => {
    expect(isRoomSignal({ kind })).toBe(false);
    const inherited: unknown = Object.assign(Object.create({ data: {} }), { kind });
    expect(isRoomSignal(inherited)).toBe(false);
  });

  it.each(
    [
      { kind: 'unknown', data: {} },
      { kind: 'ride', data: {} },
      { kind: 'Horn', data: {} },
      { kind: '', data: {} },
      { data: {} },
      { kind: 1, data: {} },
      {},
      null,
      undefined,
      [],
      'horn',
      42,
    ].map((value) => ({ value })),
  )('rejects malformed envelope $value without throwing', ({ value }) => {
    expect(() => isRoomSignal(value)).not.toThrow();
    expect(isRoomSignal(value)).toBe(false);
  });
});
