import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Quest, QuestCargo, QuestPlace } from '../quest/types.ts';
import {
  PACKING_BONUS_VND,
  PACKING_COLUMNS,
  PACKING_CONFIG,
  PACKING_ROWS,
  createPacking,
  dropPacking,
  movePacking,
  packingImbalance,
  packingPiece,
  packingScore,
  packingTolerance,
  questPackingCargo,
  rotatePacking,
  type PackingState,
} from './packing.ts';
import { advanceRound, createRound, gradeScore, startRound } from './session.ts';

// Contract: a rack 4 columns wide and 4 rows high. Pieces come one at a time in cargo order, each
// upright at column 0 (its left edge). A drop lands on the highest thing below it; a piece that
// would stick out of the top is left off and the next one comes. The load is judged once every
// piece was dropped: 0 if any was left off, else 1, plus 1 within the pass tolerance and 1 more
// within the good tolerance. Imbalance is the distance, in columns, from the middle of the rack to
// the centre of mass, each piece weighing its real kg at the middle of its width.
const small = (id: string, weightKg = 2): QuestCargo => ({
  id,
  size: 'small',
  volumeL: 2,
  weightKg,
});
const bulky = (id: string, slots: number, weightKg = 10): QuestCargo => ({
  id,
  size: 'bulky',
  slots,
  weightKg,
});

const modes = [
  { easy: false, limitMs: 40_000, tolerance: { good: 0.25, pass: 0.75 } },
  { easy: true, limitMs: 60_000, tolerance: { good: 0.5, pass: 1 } },
] as const;

interface Spot {
  readonly column: number;
  readonly turned?: boolean;
}

function dropAt(state: PackingState, { column, turned = false }: Spot, atMs = 1000): PackingState {
  let next = turned ? rotatePacking(state, atMs) : state;
  // A bound turns a broken move into a failure instead of a hung test run.
  for (let steps = 0; packingPiece(next)?.column !== column; steps += 1) {
    if (steps >= 10) throw new Error(`Cannot reach column ${column}`);
    next = movePacking(next, (packingPiece(next)?.column ?? 0) < column ? 1 : -1, atMs);
  }
  return dropPacking(next, atMs);
}

const pack = (easy: boolean, cargo: readonly QuestCargo[], spots: readonly Spot[]) =>
  spots.reduce<PackingState>((state, spot) => dropAt(state, spot), createPacking({ easy, cargo }));

describe('packing round config', () => {
  it('describes three points where only a balanced load is good', () => {
    expect(PACKING_CONFIG).toEqual({
      gameId: 'packing',
      durationMs: 40_000,
      easyTimeScale: 1.5,
      passScore: 2,
      goodScore: 3,
      maxScore: 3,
    });
    expect([0, 1, 2, 3].map((score) => gradeScore(PACKING_CONFIG, score))).toEqual([
      'low',
      'low',
      'pass',
      'good',
    ]);
    expect([PACKING_COLUMNS, PACKING_ROWS]).toEqual([4, 4]);
    expect(PACKING_BONUS_VND).toBe(10_000);
  });

  it.each(modes)('gives time and tolerance for easy=$easy', ({ easy, limitMs, tolerance }) => {
    expect(createRound(PACKING_CONFIG, { easy }).limitMs).toBe(limitMs);
    expect(packingTolerance(easy)).toEqual(tolerance);
  });
});

describe('cargo to pack', () => {
  const place: QuestPlace = { kind: 'stop', segmentId: 'road', id: 'stop' };
  const quest = (steps: Quest['steps']): Quest => ({
    id: 'quest',
    giver: place,
    steps,
    rewardVnd: 50_000,
    keepsakeIds: [],
  });

  it('is the cargo of every delivery, in order and untouched', () => {
    const [honey, box, letter] = [small('honey', 2.5), bulky('box', 1), small('letter', 1)];
    expect(
      questPackingCargo(
        quest([
          { id: 'first', type: 'deliver', to: place, cargo: [honey, box] },
          { id: 'look', type: 'visit', at: place },
          { id: 'second', type: 'deliver', to: place, cargo: [letter] },
        ]),
      ),
    ).toEqual([honey, box, letter]);
  });

  it('is empty when nothing is delivered, and an empty rack cannot be played', () => {
    expect(questPackingCargo(quest([{ id: 'look', type: 'visit', at: place }]))).toEqual([]);
    expect(() => createPacking({ easy: false, cargo: [] })).toThrow(RangeError);
  });
});

describe('piece shapes', () => {
  it.each([
    { name: 'small', cargo: small('a', 2.5), width: 1, height: 2 },
    { name: 'bulky, 1 slot', cargo: bulky('a', 1, 15), width: 2, height: 2 },
    { name: 'bulky, 2 slots', cargo: bulky('a', 2, 18), width: 2, height: 3 },
    { name: 'bulky, 3 slots', cargo: bulky('a', 3, 30), width: 2, height: 4 },
  ])('$name starts upright on the left with its real weight', ({ cargo, width, height }) => {
    const start = createPacking({ easy: false, cargo: [cargo] });
    expect(start).toMatchObject({ phase: 'placing', placed: [] });
    expect(packingPiece(start)).toEqual({
      id: 'a',
      weightKg: cargo.weightKg,
      column: 0,
      width,
      height,
    });
    const turned = rotatePacking(start, 0);
    expect(packingPiece(turned)).toMatchObject({ column: 0, width: height, height: width });
    expect(packingPiece(rotatePacking(turned, 0))).toEqual(packingPiece(start));
  });
});

describe('moving and turning', () => {
  it('moves one column per press and stops at both sides', () => {
    let state = createPacking({ easy: false, cargo: [small('a')] });
    expect(packingPiece(movePacking(state, -1, 0))?.column).toBe(0);
    const columns = Array.from({ length: 5 }, () => {
      state = movePacking(state, 1, 0);
      return packingPiece(state)?.column;
    });
    expect(columns).toEqual([1, 2, 3, 3, 3]);
    expect(packingPiece(movePacking(state, -1, 0))?.column).toBe(2);
  });

  it('pushes a piece back inside when turning it at the right side', () => {
    let state = createPacking({ easy: false, cargo: [small('a')] });
    for (let i = 0; i < 3; i += 1) state = movePacking(state, 1, 0);
    expect(packingPiece(rotatePacking(state, 0))).toMatchObject({ column: 2, width: 2, height: 1 });
  });

  it.each([0, 2, -2, 0.5, Number.NaN])('rejects move direction %s', (direction) => {
    const start = createPacking({ easy: false, cargo: [small('a')] });
    expect(() => movePacking(start, direction as 1 | -1, 0)).toThrow(RangeError);
  });
});

describe('dropping', () => {
  it('stacks on the highest piece below, else rests on the rack', () => {
    const cargo = [small('a'), small('b'), small('c')];
    const state = pack(false, cargo, [
      { column: 0 },
      { column: 0, turned: true },
      { column: 2, turned: true },
    ]);
    expect(state.placed).toEqual([
      { id: 'a', weightKg: 2, column: 0, row: 0, width: 1, height: 2 },
      { id: 'b', weightKg: 2, column: 0, row: 2, width: 2, height: 1 },
      { id: 'c', weightKg: 2, column: 2, row: 0, width: 2, height: 1 },
    ]);
  });

  it('offers the next piece upright on the left, and none after the last', () => {
    const first = createPacking({ easy: false, cargo: [small('a'), bulky('b', 1)] });
    const second = dropAt(first, { column: 2, turned: true });
    expect(second.phase).toBe('placing');
    expect(packingPiece(second)).toEqual({
      id: 'b',
      weightKg: 10,
      column: 0,
      width: 2,
      height: 2,
    });
    const done = dropAt(second, { column: 1 });
    expect(done.phase).toBe('done');
    expect(packingPiece(done)).toBeNull();
  });

  it('accepts a piece that just touches the top but leaves off one that sticks out', () => {
    const fits = pack(false, [bulky('a', 1), bulky('b', 1)], [{ column: 1 }, { column: 1 }]);
    expect(fits.placed.map((piece) => piece.row)).toEqual([0, 2]);
    expect(packingScore(fits)).toBe(3);

    const over = pack(false, [bulky('a', 2), bulky('b', 1)], [{ column: 1 }, { column: 1 }]);
    expect(over.phase).toBe('done');
    expect(over.placed.map((piece) => piece.id)).toEqual(['a']);
    // What did fit sits dead centre, so only the piece left off costs the points.
    expect(packingImbalance(over)).toBe(0);
    expect(packingScore(over)).toBe(0);
  });

  it('still offers the pieces that come after one that was left off', () => {
    const cargo = [bulky('a', 2), bulky('b', 1), small('c')];
    const spots = [{ column: 0 }, { column: 0 }, { column: 3 }];
    const state = pack(false, cargo, spots);
    expect(state.placed.map((piece) => piece.id)).toEqual(['a', 'c']);
    expect(packingScore(state)).toBe(0);
  });
});

describe('balance', () => {
  it('has no imbalance to show before anything is placed', () => {
    expect(packingImbalance(createPacking({ easy: false, cargo: [small('a')] }))).toBeNull();
  });

  it.each([
    { name: 'flat in the middle', spot: { column: 1, turned: true }, off: 0, scores: [3, 3] },
    { name: 'upright near the middle', spot: { column: 2 }, off: 0.5, scores: [2, 3] },
    { name: 'flat at the side', spot: { column: 0, turned: true }, off: 1, scores: [1, 2] },
    { name: 'upright at the side', spot: { column: 0 }, off: 1.5, scores: [1, 1] },
  ])('judges one small piece $name', ({ spot, off, scores }) => {
    const states = [false, true].map((easy) => pack(easy, [small('a')], [spot]));
    expect(states.map(packingImbalance)).toEqual([off, off]);
    expect(states.map(packingScore)).toEqual(scores);
  });

  it('uses real kilograms, so a light piece hardly offsets a heavy one', () => {
    const spots = [{ column: 0 }, { column: 2 }];
    // Centres 1 and 3: equal weights meet in the middle, 15 kg against 5 kg sit half a column off.
    const equal = pack(false, [bulky('a', 1, 10), bulky('b', 1, 10)], spots);
    const uneven = pack(false, [bulky('a', 1, 15), bulky('b', 1, 5)], spots);
    expect(packingImbalance(equal)).toBeCloseTo(0);
    expect(packingScore(equal)).toBe(3);
    expect(packingImbalance(uneven)).toBeCloseTo(0.5);
    expect(packingScore(uneven)).toBe(2);
  });

  it('gives no points while a piece is still waiting', () => {
    const half = pack(false, [small('a'), small('b')], [{ column: 1, turned: true }]);
    expect(packingImbalance(half)).toBe(0);
    expect(packingScore(half)).toBe(0);
  });
});

describe.each(modes)('round rules, easy=$easy', ({ easy, limitMs, tolerance }) => {
  const cargo = [small('a', 2.5), bulky('b', 1)];

  it('ignores every action once the load is finished', () => {
    const done = pack(easy, cargo, [{ column: 1, turned: true }, { column: 1 }]);
    expect(packingScore(done)).toBe(3);
    expect(movePacking(done, 1, 2000)).toEqual(done);
    expect(rotatePacking(done, 2000)).toEqual(done);
    expect(dropPacking(done, 2000)).toEqual(done);
  });

  it('works until just before the limit and ignores everything from then on', () => {
    const start = createPacking({ easy, cargo });
    const last = limitMs - 1;
    expect(packingPiece(movePacking(start, 1, last))?.column).toBe(1);
    expect(packingPiece(rotatePacking(start, last))?.width).toBe(2);
    expect(dropPacking(start, last).placed).toHaveLength(1);
    for (const late of [limitMs, limitMs + 5000]) {
      expect(movePacking(start, 1, late)).toEqual(start);
      expect(rotatePacking(start, late)).toEqual(start);
      expect(dropPacking(start, late)).toEqual(start);
    }
  });

  it('grades an unfinished load as low when time runs out', () => {
    const half = dropAt(createPacking({ easy, cargo }), { column: 1, turned: true });
    const running = startRound(createRound(PACKING_CONFIG, { easy }), {
      placeId: 'place',
      clockMin: 600,
    }).state;
    const step = advanceRound(running, { elapsedMs: limitMs, score: packingScore(half) });
    expect(step.emitted).toMatchObject({ type: 'result', gameId: 'packing', grade: 'low' });
  });

  it.each([-1, Number.NaN, Infinity])('rejects elapsed time %s', (elapsedMs) => {
    const start = createPacking({ easy, cargo });
    expect(() => movePacking(start, 1, elapsedMs)).toThrow(RangeError);
    expect(() => rotatePacking(start, elapsedMs)).toThrow(RangeError);
    expect(() => dropPacking(start, elapsedMs)).toThrow(RangeError);
  });

  it('does not mutate earlier states or the given cargo', () => {
    const start = createPacking({ easy, cargo });
    const half = dropPacking(start, 0);
    const before = JSON.stringify([start, half, cargo]);
    movePacking(half, 1, 0);
    rotatePacking(half, 0);
    dropPacking(half, 0);
    expect(JSON.stringify([start, half, cargo])).toBe(before);
  });

  it('keeps every load inside the rack, supported, never overlapping, and judged by its balance', () => {
    const piece = fc.oneof(
      fc.integer({ min: 1, max: 15 }).map((kg) => small('small', kg)),
      fc
        .record({ slots: fc.integer({ min: 1, max: 3 }), kg: fc.integer({ min: 1, max: 40 }) })
        .map(({ slots, kg }) => bulky('bulky', slots, kg)),
    );
    const action = fc.constantFrom('left', 'right', 'turn', 'drop');
    fc.assert(
      fc.property(
        fc.array(piece, { minLength: 1, maxLength: 5 }),
        fc.array(action, { maxLength: 60 }),
        (load, actions) => {
          let state = createPacking({ easy, cargo: load });
          for (const name of actions) {
            if (name === 'drop') state = dropPacking(state, 0);
            else if (name === 'turn') state = rotatePacking(state, 0);
            else state = movePacking(state, name === 'left' ? -1 : 1, 0);
            const waiting = packingPiece(state);
            if (waiting !== null) {
              expect(waiting.column).toBeGreaterThanOrEqual(0);
              expect(waiting.column + waiting.width).toBeLessThanOrEqual(4);
            }
          }

          const filled = new Set<string>();
          let kg = 0;
          let moment = 0;
          for (const { column, row, width, height, weightKg } of state.placed) {
            const across = Array.from({ length: width }, (_, i) => column + i);
            expect(column >= 0 && column + width <= 4 && row >= 0 && row + height <= 4).toBe(true);
            expect(row === 0 || across.some((x) => filled.has(`${x},${row - 1}`))).toBe(true);
            for (const x of across) {
              for (let y = row; y < row + height; y += 1) {
                expect(filled.has(`${x},${y}`)).toBe(false);
                filled.add(`${x},${y}`);
              }
            }
            kg += weightKg;
            moment += weightKg * (column + width / 2);
          }

          const off = packingImbalance(state);
          if (off === null) expect(state.placed).toEqual([]);
          else expect(off).toBeCloseTo(Math.abs(moment / kg - 2));
          const complete = state.placed.length === load.length && off !== null;
          expect(packingScore(state)).toBe(
            complete ? 1 + (off <= tolerance.pass ? 1 : 0) + (off <= tolerance.good ? 1 : 0) : 0,
          );
        },
      ),
    );
  });
});
