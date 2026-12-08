import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import type { MusicTrack } from './schema.ts';
import {
  MAX_QUEUE,
  createQueue,
  addTrack,
  removeAt,
  moveTrack,
  playAt,
  nextIndex,
  previousIndex,
  setRepeat,
  shuffleQueue,
  parseStoredQueue,
} from './queue.ts';

type YouTubeTrack = Extract<MusicTrack, { source: 'youtube' }>;
type Queue = { items: YouTubeTrack[]; current: number; repeat: boolean };
const track = (id: string): YouTubeTrack => ({
  id,
  source: 'youtube',
  title: `Track ${id}`,
  videoId: 'dQw4w9WgXcQ',
});
const queue = (ids = ['a', 'b', 'c', 'd'], current = 1, repeat = false): Queue => ({
  items: ids.map(track),
  current,
  repeat,
});
const ids = (q: Queue) => q.items.map((item) => item.id);
const currentId = (q: Queue) => q.items[q.current]?.id;
function frozen(q: Queue): Queue {
  for (const item of q.items) Object.freeze(item);
  Object.freeze(q.items);
  Object.freeze(q);
  return q;
}
function expectIndexError(call: () => unknown): void {
  expect(call).toThrow(RangeError);
  expect(call).toThrow(/index/i);
}
const invalidIndices = [-1, 4, 5, 0.5, NaN, Infinity, -Infinity];

describe('createQueue / addTrack', () => {
  it('creates independent empty queues', () => {
    const q: Queue = createQueue();
    const other: Queue = createQueue();
    expect(q).toStrictEqual({ items: [], current: -1, repeat: false });
    expect(other).toEqual(q);
    expect(other).not.toBe(q);
    expect(other.items).not.toBe(q.items);
  });

  it('appends multiple tracks without automatically selecting one', () => {
    let q: Queue = createQueue();
    for (const id of ['a', 'b', 'c']) q = addTrack(q, track(id));
    expect(q).toEqual(queue(['a', 'b', 'c'], -1));
    expect(addTrack(queue(), track('e'))).toEqual(queue(['a', 'b', 'c', 'd', 'e']));
  });

  it.each([
    { current: -1, expected: ['x', 'a', 'b', 'c', 'd'] },
    { current: 0, expected: ['a', 'x', 'b', 'c', 'd'] },
    { current: 1, expected: ['a', 'b', 'x', 'c', 'd'] },
    { current: 3, expected: ['a', 'b', 'c', 'd', 'x'] },
  ])('inserts next after current=$current while retaining selection', ({ current, expected }) => {
    const q = queue(undefined, current);
    const result: Queue = addTrack(q, track('x'), { next: true });
    expect(ids(result)).toEqual(expected);
    expect(result.current).toBe(current);
    expect(currentId(result)).toBe(currentId(q));
  });

  it('inserts next into an empty queue without selecting it', () => {
    expect(addTrack(createQueue(), track('a'), { next: true })).toEqual(queue(['a'], -1));
  });

  it.each([false, true])('returns the original queue for duplicate ID, next=%s', (next) => {
    const q = frozen(queue());
    expect(addTrack(q, { ...track('b'), title: 'Replacement' }, { next })).toBe(q);
  });

  it('accepts exactly 200 tracks, rejects the 201st, and still ignores duplicates at capacity', () => {
    expect(MAX_QUEUE).toBe(200);
    const q = queue(
      Array.from({ length: 199 }, (_, i) => String(i)),
      100,
    );
    const full: Queue = addTrack(frozen(q), track('199'));
    expect(full.items).toHaveLength(200);
    expect(full.current).toBe(100);
    frozen(full);
    const overflow = () => addTrack(full, track('200'));
    expect(overflow).toThrow(RangeError);
    expect(overflow).toThrow(/queue.*full/i);
    expect(addTrack(full, track('0'))).toBe(full);
    expect(full.items).toHaveLength(200);
  });
});

describe('removeAt', () => {
  it.each([
    { current: 2, index: 0, expected: ['b', 'c', 'd'], selected: 1 },
    { current: 1, index: 3, expected: ['a', 'b', 'c'], selected: 1 },
    { current: 1, index: 1, expected: ['a', 'c', 'd'], selected: 1 },
    { current: 3, index: 3, expected: ['a', 'b', 'c'], selected: -1 },
    { current: -1, index: 0, expected: ['b', 'c', 'd'], selected: -1 },
  ])('removes index=$index with current=$current', ({ current, index, expected, selected }) => {
    expect(removeAt(queue(undefined, current, true), index)).toEqual(
      queue(expected, selected, true),
    );
  });

  it.each([-1, 0])('removes the sole item with current=%i', (current) => {
    expect(removeAt(queue(['a'], current), 0)).toEqual(createQueue());
  });

  it.each(invalidIndices)('rejects invalid index %s', (index) => {
    expectIndexError(() => removeAt(frozen(queue()), index));
  });
  it('rejects removal from an empty queue', () => {
    expectIndexError(() => removeAt(createQueue(), 0));
  });
});

describe('moveTrack / playAt', () => {
  it.each([
    { from: 0, to: 3, expected: ['b', 'c', 'd', 'a'], current: 0 },
    { from: 1, to: 0, expected: ['b', 'a', 'c', 'd'], current: 0 },
    { from: 3, to: 1, expected: ['a', 'd', 'b', 'c'], current: 2 },
    { from: 0, to: 1, expected: ['b', 'a', 'c', 'd'], current: 0 },
    { from: 1, to: 3, expected: ['a', 'c', 'd', 'b'], current: 3 },
  ])('moves $from → $to and follows the playing track', ({ from, to, expected, current }) => {
    expect(moveTrack(queue(), from, to)).toEqual(queue(expected, current));
  });

  it('preserves an unselected queue and creates a new object for from === to', () => {
    const q = frozen(queue(undefined, -1, true));
    expect(moveTrack(q, 0, 3)).toEqual(queue(['b', 'c', 'd', 'a'], -1, true));
    const same: Queue = moveTrack(q, 2, 2);
    expect(same).toEqual(q);
    expect(same).not.toBe(q);
  });

  it.each([0, 1, 3])('selects index %i without changing items or repeat', (index) => {
    expect(playAt(queue(undefined, -1, true), index)).toEqual(queue(undefined, index, true));
  });

  it.each(invalidIndices)('rejects invalid move/play index %s', (index) => {
    const q = frozen(queue());
    expectIndexError(() => moveTrack(q, index, 0));
    expectIndexError(() => moveTrack(q, 0, index));
    expectIndexError(() => moveTrack(q, index, index));
    expectIndexError(() => playAt(q, index));
  });
  it('rejects move and play in an empty queue', () => {
    expectIndexError(() => moveTrack(createQueue(), 0, 0));
    expectIndexError(() => playAt(createQueue(), 0));
  });
});

describe('navigation / repeat', () => {
  it.each([false, true])('handles empty and unselected queues with repeat=%s', (repeat) => {
    expect(nextIndex(queue([], -1, repeat))).toBeNull();
    expect(previousIndex(queue([], -1, repeat))).toBeNull();
    expect(nextIndex(queue(['a', 'b'], -1, repeat))).toBe(0);
  });
  it('advances and goes back from the middle', () => {
    expect(nextIndex(frozen(queue()))).toBe(2);
    expect(previousIndex(frozen(queue()))).toBe(0);
  });
  it.each([false, true])('handles both ends and a singleton with repeat=%s', (repeat) => {
    expect(nextIndex(queue(undefined, 3, repeat))).toBe(repeat ? 0 : null);
    expect(previousIndex(queue(undefined, 0, repeat))).toBe(repeat ? 3 : 0);
    expect(nextIndex(queue(['a'], 0, repeat))).toBe(repeat ? 0 : null);
    expect(previousIndex(queue(['a'], 0, repeat))).toBe(0);
  });
  it.each([false, true])('sets repeat=%s explicitly', (on) => {
    expect(setRepeat(queue(undefined, 2, !on), on)).toEqual(queue(undefined, 2, on));
  });
});

function sequence(values: number[]): () => number {
  let index = 0;
  return () => {
    const value = values[index++];
    if (value === undefined) throw new Error('Unexpected extra random draw');
    return value;
  };
}

describe('shuffleQueue', () => {
  it('pins the current track first and shuffles the remainder with descending Fisher–Yates', () => {
    // Pin b: [a,c,d,e]; i=3,j=0 → [e,c,d,a]; i=2,j=1 → [e,d,c,a]; i=1,j=0 → [d,e,c,a].
    const q = frozen(queue(['a', 'b', 'c', 'd', 'e'], 1, true));
    expect(shuffleQueue(q, sequence([0, 0.5, 0]))).toEqual(
      queue(['b', 'd', 'e', 'c', 'a'], 0, true),
    );
  });
  it('shuffles all items when unselected and keeps current=-1', () => {
    // [a,b,c,d]: i=3,j=0 → [d,b,c,a]; i=2,j=1 → [d,c,b,a]; i=1,j=0 → [c,d,b,a].
    expect(shuffleQueue(queue(undefined, -1), sequence([0, 0.5, 0]))).toEqual(
      queue(['c', 'd', 'b', 'a'], -1),
    );
  });
  it.each([-1, 0])('handles a singleton with current=%i without drawing randomness', (current) => {
    expect(shuffleQueue(queue(['a'], current), sequence([]))).toEqual(queue(['a'], current));
  });
  it('handles an empty queue without drawing randomness', () => {
    const q = frozen(queue([], -1, true));
    const result: Queue = shuffleQueue(q, sequence([]));
    expect(result).toEqual(q);
    expect(result).not.toBe(q);
  });
});

describe('purity', () => {
  it('never mutates frozen queue/items/tracks/options and returns a new queue for every nonduplicate edit', () => {
    const q = frozen(queue(undefined, 1, true));
    const before = JSON.parse(JSON.stringify(q)) as Queue;
    const incoming = Object.freeze(track('x'));
    const opts = Object.freeze({ next: true });
    const calls: (() => Queue)[] = [
      () => addTrack(q, incoming),
      () => addTrack(q, incoming, opts),
      () => removeAt(q, 0),
      () => moveTrack(q, 0, 3),
      () => moveTrack(q, 1, 1),
      () => playAt(q, 2),
      () => playAt(q, 1),
      () => setRepeat(q, false),
      () => setRepeat(q, true),
      () => shuffleQueue(q, () => 0.5),
      () => parseStoredQueue(q),
    ];
    for (const call of calls) {
      expect(call()).not.toBe(q);
      expect(q).toEqual(before);
    }
    expect(nextIndex(q)).toBe(2);
    expect(previousIndex(q)).toBe(0);
    expect(q).toEqual(before);
    expect(incoming).toEqual(track('x'));
    expect(opts).toEqual({ next: true });
  });
});

describe('parseStoredQueue', () => {
  it.each([
    null,
    undefined,
    'saved',
    JSON.stringify(queue()),
    [],
    {},
    { items: [] },
    { current: -1, repeat: false },
    { items: [], repeat: false },
    { items: [], current: -1 },
    { items: 'bad', current: -1, repeat: false },
  ])('resets invalid or incomplete storage %j', (raw) => {
    expect(parseStoredQueue(raw)).toEqual(createQueue());
  });
  it('round trips a valid frozen queue, including a playlist-only track', () => {
    const q = frozen({
      items: [
        track('a'),
        { id: 'playlist', source: 'youtube', title: 'Playlist', playlistId: 'PLabcdefghij' },
      ],
      current: 1,
      repeat: true,
    });
    expect(parseStoredQueue(q)).toStrictEqual(q);
  });
  it('filters malformed, legacy and duplicate rows while keeping the first occurrence', () => {
    const raw = {
      items: [
        track('a'),
        null,
        { ...track('bad'), videoId: 'short' },
        { id: 'radio', source: 'radio', title: 'Radio', streamUrl: 'https://a.test/live' },
        { id: 'old', source: 'jamendo', title: 'Old' },
        { id: 'missing', source: 'youtube', title: 'Missing IDs' },
        { ...track('a'), title: 'Duplicate' },
        track('b'),
      ],
      current: 0,
      repeat: true,
    };
    const before = JSON.stringify(raw);
    Object.freeze(raw.items);
    Object.freeze(raw);
    expect(parseStoredQueue(raw)).toEqual(queue(['a', 'b'], 0, true));
    expect(JSON.stringify(raw)).toBe(before);
  });
  it.each([1, 2])(
    'clears current pointing to a rejected or duplicate original row %i',
    (current) => {
      expect(
        parseStoredQueue({
          items: [track('a'), null, track('a'), track('b')],
          current,
          repeat: false,
        }),
      ).toEqual(queue(['a', 'b'], -1));
    },
  );
  it('remaps a surviving current by track identity after filtering earlier rows', () => {
    expect(
      parseStoredQueue({ items: [null, track('a'), track('b')], current: 2, repeat: false }),
    ).toEqual(queue(['a', 'b'], 1));
  });
  it.each([-2, 2, 100, 0.5, '0', null, NaN, Infinity])(
    'clears invalid current %j without discarding valid tracks',
    (current) => {
      expect(parseStoredQueue({ items: [track('a'), track('b')], current, repeat: true })).toEqual(
        queue(['a', 'b'], -1, true),
      );
    },
  );
  it.each([null, 1, 'true', {}])('defaults nonboolean repeat %j to false', (repeat) => {
    expect(parseStoredQueue({ items: [track('a')], current: 0, repeat })).toEqual(queue(['a'], 0));
  });
  it('resets current when all tracks are discarded', () => {
    expect(parseStoredQueue({ items: [null], current: 0, repeat: true })).toEqual(
      queue([], -1, true),
    );
  });
  it.each([199, 200])('caps retained tracks at 200 and handles current=%i', (current) => {
    const tracks = Array.from({ length: 202 }, (_, i) => track(String(i)));
    const result: Queue = parseStoredQueue({
      items: [null, ...tracks],
      current: current + 1,
      repeat: true,
    });
    expect(ids(result)).toEqual(tracks.slice(0, 200).map((item) => item.id));
    expect(result.current).toBe(current === 199 ? 199 : -1);
    expect(result.repeat).toBe(true);
  });
});

describe('queue properties', () => {
  const uniqueIds = fc
    .uniqueArray(fc.integer({ min: 0, max: 999 }), { minLength: 1, maxLength: 200 })
    .map((values) => values.map(String));
  it('move and shuffle preserve IDs; move follows the same playing track (property)', () => {
    fc.assert(
      fc.property(uniqueIds, fc.nat(), fc.nat(), fc.nat(), (values, selected, from, to) => {
        const q = frozen(queue(values, selected % values.length, true));
        const moved: Queue = moveTrack(q, from % values.length, to % values.length);
        const shuffled: Queue = shuffleQueue(q, () => 0.375);
        expect(ids(moved).sort()).toEqual([...values].sort());
        expect(ids(shuffled).sort()).toEqual([...values].sort());
        expect(currentId(moved)).toBe(currentId(q));
        expect(currentId(shuffled)).toBe(currentId(q));
        expect(shuffled.current).toBe(0);
      }),
    );
  });
  it('maintains uniqueness, current bounds and capacity after random operation sequences (property)', () => {
    const operation = fc.record({
      kind: fc.constantFrom('add', 'remove', 'move', 'play', 'shuffle'),
      a: fc.nat({ max: 500 }),
      b: fc.nat({ max: 500 }),
      next: fc.boolean(),
    });
    fc.assert(
      fc.property(fc.array(operation, { minLength: 1, maxLength: 400 }), (operations) => {
        let q: Queue = createQueue();
        for (const op of operations) {
          const before = JSON.stringify(q);
          frozen(q);
          const prior = q;
          const length = q.items.length;
          if (op.kind === 'add') {
            const incoming = track(String(op.a));
            if (length === 200 && !ids(q).includes(incoming.id)) {
              const overflow = () => addTrack(q, incoming, { next: op.next });
              expect(overflow).toThrow(RangeError);
              expect(overflow).toThrow(/queue.*full/i);
            } else q = addTrack(q, incoming, { next: op.next });
          } else if (op.kind === 'shuffle') {
            q = shuffleQueue(q, () => (op.a % 100) / 100);
            expect(ids(q).sort()).toEqual(ids(prior).sort());
          } else if (length > 0) {
            const index = op.a % length;
            if (op.kind === 'remove') q = removeAt(q, index);
            if (op.kind === 'play') q = playAt(q, index);
            if (op.kind === 'move') {
              q = moveTrack(q, index, op.b % length);
              expect(ids(q).sort()).toEqual(ids(prior).sort());
              expect(currentId(q)).toBe(currentId(prior));
            }
          }
          expect(JSON.stringify(prior)).toBe(before);
          expect(new Set(ids(q)).size).toBe(q.items.length);
          expect(q.items.length).toBeLessThanOrEqual(200);
          expect(Number.isInteger(q.current)).toBe(true);
          expect(q.current).toBeGreaterThanOrEqual(-1);
          expect(q.current).toBeLessThan(q.items.length);
        }
      }),
    );
  });
});
