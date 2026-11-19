import { describe, expect, it } from 'vitest';
import { LAG_WARN_M, LAG_CLEAR_M, lagWarnings } from './lag';

const ME = '11111111-1111-4111-8111-111111111111';
const FRIEND = '22222222-2222-4222-8222-222222222222';
const OTHER = '33333333-3333-4333-8333-333333333333';

describe('lagWarnings (group-sync-design §2.3)', () => {
  it('exports warning 2000 m and clearing 1800 m thresholds', () => {
    expect(LAG_WARN_M).toBe(2000);
    expect(LAG_CLEAR_M).toBe(1800);
  });

  it('returns an empty set without friends, clearing even a previous self warning', () => {
    expect(lagWarnings({ userId: ME, distM: 0 }, [], new Set([ME, FRIEND]))).toEqual(new Set());
  });

  it('warns for a friend 2001 m behind me', () => {
    expect(
      lagWarnings({ userId: ME, distM: 3000 }, [{ userId: FRIEND, distM: 999 }], new Set()),
    ).toEqual(new Set([FRIEND]));
  });

  it('does not warn at exactly 2000 m behind', () => {
    expect(
      lagWarnings({ userId: ME, distM: 3000 }, [{ userId: FRIEND, distM: 1000 }], new Set()),
    ).toEqual(new Set());
  });

  it('warns for myself when I am 2500 m behind the leader', () => {
    expect(
      lagWarnings({ userId: ME, distM: 500 }, [{ userId: FRIEND, distM: 3000 }], new Set()),
    ).toEqual(new Set([ME]));
  });

  it.each([
    { gap: 1900, expected: [FRIEND] },
    { gap: 1800, expected: [FRIEND] },
    { gap: 1799, expected: [] },
  ])('keeps a previous friend warning until gap < 1800: $gap m', ({ gap, expected }) => {
    expect(
      lagWarnings(
        { userId: ME, distM: 3000 },
        [{ userId: FRIEND, distM: 3000 - gap }],
        new Set([FRIEND]),
      ),
    ).toEqual(new Set(expected));
  });

  it('does not create a warning at 1900 m without a previous warning', () => {
    expect(
      lagWarnings({ userId: ME, distM: 3000 }, [{ userId: FRIEND, distM: 1100 }], new Set()),
    ).toEqual(new Set());
  });

  it.each([
    { gap: 1900, expected: [ME] },
    { gap: 1799, expected: [] },
  ])('applies hysteresis to myself at $gap m', ({ gap, expected }) => {
    expect(
      lagWarnings(
        { userId: ME, distM: 3000 - gap },
        [{ userId: FRIEND, distM: 3000 }],
        new Set([ME]),
      ),
    ).toEqual(new Set(expected));
  });

  it('clears a previous warning for the friend who is now the leader', () => {
    expect(
      lagWarnings({ userId: ME, distM: 500 }, [{ userId: FRIEND, distM: 3000 }], new Set([FRIEND])),
    ).toEqual(new Set([ME]));
  });

  it('never warns tied leaders, including myself, even if both had previous warnings', () => {
    expect(
      lagWarnings(
        { userId: ME, distM: 3000 },
        [{ userId: FRIEND, distM: 3000 }],
        new Set([ME, FRIEND]),
      ),
    ).toEqual(new Set());
  });

  it.each([false, true])(
    'uses the maximum distance for duplicate friend IDs (reverse=%s)',
    (reverse) => {
      const friends = [
        { userId: FRIEND, distM: 0 },
        { userId: FRIEND, distM: 4000 },
        { userId: OTHER, distM: 1900 },
      ];
      if (reverse) friends.reverse();
      expect(lagWarnings({ userId: ME, distM: 2000 }, friends, new Set())).toEqual(
        new Set([OTHER]),
      );
    },
  );

  it('returns a fresh Set and leaves frozen inputs and the previous Set unchanged', () => {
    const me = Object.freeze({ userId: ME, distM: 3000 });
    const friends = Object.freeze([Object.freeze({ userId: FRIEND, distM: 1100 })]);
    // Object.freeze alone does not protect Set entries; guard its mutators too.
    const immutableSet = new Set([FRIEND, ME]);
    const rejectMutation = (): never => {
      throw new Error('previous warnings must not be mutated');
    };
    Object.defineProperties(immutableSet, {
      add: { value: rejectMutation },
      delete: { value: rejectMutation },
      clear: { value: rejectMutation },
    });
    const previous: ReadonlySet<string> = Object.freeze(immutableSet);
    const result = lagWarnings(me, friends, previous);
    expect(result).toBeInstanceOf(Set);
    expect(result).not.toBe(previous);
    expect(result).toEqual(new Set([FRIEND]));
    expect([...previous]).toEqual([FRIEND, ME]);
    expect(me).toEqual({ userId: ME, distM: 3000 });
    expect(friends).toEqual([{ userId: FRIEND, distM: 1100 }]);
    result.add(OTHER);
    expect(previous.has(OTHER)).toBe(false);
  });
});
