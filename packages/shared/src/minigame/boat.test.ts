import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createRound, type MiniGameConfig } from './session.ts';

type BoatSteer = -1 | 0 | 1;
type BoatPass = 'clear' | 'bump';
interface BoatGate {
  readonly distM: number;
  readonly gapX: number;
}
interface BoatState {
  readonly easy: boolean;
  readonly gates: readonly BoatGate[];
  readonly passes: readonly BoatPass[];
  readonly timeMs: number;
  readonly x: number;
  readonly vx: number;
  readonly steer: BoatSteer;
}
interface BoatModule {
  readonly BOAT_CONFIG: MiniGameConfig;
  readonly BOAT_RIVER: {
    readonly halfWidthM: number;
    readonly firstGateM: number;
    readonly gateSpacingM: number;
    readonly finishM: number;
  };
  boatGates(seed: number): readonly BoatGate[];
  createBoat(options: { easy: boolean; gates: readonly BoatGate[] }): BoatState;
  advanceBoat(state: BoatState, elapsedMs: number): BoatState;
  steerBoat(state: BoatState, steer: BoatSteer, elapsedMs: number): BoatState;
  boatDistanceM(state: BoatState): number;
  boatToleranceM(easy: boolean): number;
  boatScore(state: BoatState): number;
  boatDone(state: BoatState): boolean;
}

// tại sao: đường dẫn nằm trong biến để typecheck vẫn chạy được khi boat.ts chưa có.
const modulePath = './boat.ts';
let loadError: unknown;
const mod = (await import(modulePath).catch((error: unknown) => {
  loadError = error;
  return {};
})) as Partial<BoatModule>;

function need<K extends keyof BoatModule>(name: K): BoatModule[K] {
  const value = mod[name];
  if (value === undefined) {
    throw new Error(`boat.ts does not export ${name}: ${String(loadError)}`);
  }
  return value as BoatModule[K];
}

const boatGates: BoatModule['boatGates'] = (seed) => need('boatGates')(seed);
const createBoat: BoatModule['createBoat'] = (options) => need('createBoat')(options);
const advanceBoat: BoatModule['advanceBoat'] = (state, at) => need('advanceBoat')(state, at);
const steerBoat: BoatModule['steerBoat'] = (state, steer, at) =>
  need('steerBoat')(state, steer, at);
const boatDistanceM: BoatModule['boatDistanceM'] = (state) => need('boatDistanceM')(state);
const boatScore: BoatModule['boatScore'] = (state) => need('boatScore')(state);
const boatDone: BoatModule['boatDone'] = (state) => need('boatDone')(state);

// firstMs là lúc thuyền tới khe đầu (20 m), endMs là lúc tới đích (206 m).
const modes = [
  { easy: false, limitMs: 44_000, toleranceM: 1.1, firstMs: 4000, gapMs: 3200, endMs: 41_200 },
  { easy: true, limitMs: 57_200, toleranceM: 1.7, firstMs: 5000, gapMs: 4000, endMs: 51_500 },
] as const;
const SEEDS = Array.from({ length: 100 }, (_, i) => i * 7919 + 1);
const seedArb = fc.integer({ min: 0, max: 0xffff_ffff });

/** Khe đầu ở firstGapX, sau đó đổi bên lần lượt. */
const gatesFrom = (firstGapX: number): readonly BoatGate[] =>
  Array.from({ length: 12 }, (_, i) => ({
    distM: 20 + 16 * i,
    gapX: i % 2 === 0 ? firstGapX : -firstGapX,
  }));
const boat = (patch: Partial<BoatState> = {}): BoatState => ({
  ...createBoat({ easy: false, gates: gatesFrom(2) }),
  ...patch,
});

/** Đóng băng cả cây: hàm nào sửa state đầu vào sẽ ném TypeError ngay tại chỗ sửa. */
function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
  return value;
}

describe('boat constants', () => {
  it('describes twelve gates where six pass and ten are good', () => {
    expect(need('BOAT_CONFIG')).toEqual({
      gameId: 'boat',
      durationMs: 44_000,
      easyTimeScale: 1.3,
      passScore: 6,
      goodScore: 10,
      maxScore: 12,
    });
    expect(need('BOAT_RIVER')).toEqual({
      halfWidthM: 5,
      firstGateM: 20,
      gateSpacingM: 16,
      finishM: 206,
    });
  });

  it.each(modes)('has its time limit and tolerance: easy=$easy', (mode) => {
    expect(createRound(need('BOAT_CONFIG'), { easy: mode.easy }).limitMs).toBe(mode.limitMs);
    expect(need('boatToleranceM')(mode.easy)).toBe(mode.toleranceM);
  });
});

describe('boatGates', () => {
  it('spaces twelve gates evenly, off centre, never three in a row on one side', () => {
    fc.assert(
      fc.property(seedArb, (seed) => {
        const gates = boatGates(seed);
        expect(gates.map((gate) => gate.distM)).toEqual([
          20, 36, 52, 68, 84, 100, 116, 132, 148, 164, 180, 196,
        ]);
        for (const { gapX } of gates) {
          expect(Math.abs(gapX)).toBeGreaterThanOrEqual(1.8);
          expect(Math.abs(gapX)).toBeLessThanOrEqual(3.8);
        }
        const sides = gates.map((gate) => (gate.gapX > 0 ? 'R' : 'L')).join('');
        expect(sides).not.toMatch(/LLL|RRR/);
      }),
    );
  });

  it('repeats for a seed and varies between seeds', () => {
    const rivers = SEEDS.map((seed) => boatGates(seed));
    expect(SEEDS.map((seed) => boatGates(seed))).toEqual(rivers);
    expect(new Set(rivers.map((gates) => JSON.stringify(gates))).size).toBe(100);
    // Cả hai bên đều có thể là khe đầu, nên không đoán trước được.
    expect(new Set(rivers.map((gates) => Math.sign(gates[0]?.gapX ?? 0)))).toEqual(
      new Set([1, -1]),
    );
  });
});

describe('createBoat', () => {
  it.each([false, true])('starts still in the middle with no gate judged: easy=%s', (easy) => {
    const gates = gatesFrom(2);
    const start = createBoat({ easy, gates });
    expect(start).toEqual({ easy, gates, passes: [], timeMs: 0, x: 0, vx: 0, steer: 0 });
    expect(boatDistanceM(start)).toBe(0);
    expect(boatScore(start)).toBe(0);
    expect(boatDone(start)).toBe(false);
  });
});

describe('boat time and distance', () => {
  it('drifts 5 m/s, or 4 m/s in easy mode', () => {
    expect(boatDistanceM(advanceBoat(boat(), 3000))).toBeCloseTo(15, 9);
    expect(boatDistanceM(advanceBoat(boat({ easy: true }), 3000))).toBeCloseTo(12, 9);
  });

  it('moves in whole 50 ms steps and keeps the same object between them', () => {
    const start = boat();
    expect(advanceBoat(start, 0)).toBe(start);
    expect(advanceBoat(start, 49)).toBe(start);
    expect(advanceBoat(start, 50).timeMs).toBe(50);
    const later = advanceBoat(start, 1099);
    expect(later.timeMs).toBe(1050);
    expect(advanceBoat(later, 1099)).toBe(later);
    expect(advanceBoat(later, 200)).toBe(later);
  });

  it('still changes steer between steps or with an older time, without moving', () => {
    const later = advanceBoat(boat(), 1000);
    expect(steerBoat(later, 1, 1049)).toEqual({ ...later, steer: 1 });
    expect(steerBoat(later, -1, 300)).toEqual({ ...later, steer: -1 });
    expect(steerBoat(later, 0, 1049)).toBe(later);
  });

  it.each(modes)('is done at 206 m, before the time limit: easy=$easy', (mode) => {
    const start = boat({ easy: mode.easy });
    const before = advanceBoat(start, mode.endMs - 50);
    expect(boatDone(before)).toBe(false);
    expect(before.passes).toHaveLength(12);
    const done = advanceBoat(start, mode.limitMs);
    expect(done.timeMs).toBe(mode.endMs);
    expect(boatDone(done)).toBe(true);
    expect(done.passes).toHaveLength(12);
    expect(advanceBoat(done, mode.limitMs + 9999)).toBe(done);
  });
});

describe('boat steering', () => {
  it.each([1, -1] as const)('eases towards 3.5 m/s for steer %i', (steer) => {
    const start = steerBoat(boat(), steer, 0);
    const first = advanceBoat(start, 50);
    expect(first.vx).toBeCloseTo(steer * 0.4375, 9);
    expect(first.x).toBeCloseTo(steer * 0.021875, 9);
    const second = advanceBoat(start, 100);
    expect(second.vx).toBeCloseTo(steer * 0.8203125, 9);
    expect(second.x).toBeCloseTo(steer * 0.062890625, 9);
    // Tổng cấp số nhân sau 20 bước, mỗi bước còn lại 7/8 độ lệch so với 3,5 m/s.
    const left = 0.875 ** 20;
    const later = advanceBoat(start, 1000);
    expect(later.vx).toBeCloseTo(steer * 3.5 * (1 - left), 9);
    expect(later.x).toBeCloseTo(steer * 0.175 * (20 - 7 * (1 - left)), 9);
  });

  it('keeps gliding after release, slower and slower', () => {
    const moving = boat({ vx: 2 });
    const next = advanceBoat(moving, 50);
    expect(next.vx).toBeCloseTo(1.75, 9);
    expect(next.x).toBeCloseTo(0.0875, 9);
    // Trôi tổng cộng 2 * 0.05 * 7 = 0,7 m rồi coi như đứng.
    expect(advanceBoat(moving, 3900).x).toBeCloseTo(0.7, 3);
  });

  it('advances with the old steer first, then steers', () => {
    const right = steerBoat(boat(), 1, 0);
    const released = steerBoat(right, 0, 1030);
    expect(released).toEqual({ ...advanceBoat(right, 1000), steer: 0 });
    expect(advanceBoat(released, 1050).vx).toBeCloseTo(released.vx * 0.875, 9);
  });

  it.each([1, -1] as const)('stops dead at the bank on side %i', (side) => {
    const start = boat({ x: side * 4.95, vx: side * 3.5, steer: side });
    expect(advanceBoat(start, 50)).toMatchObject({ x: side * 5, vx: 0 });
    const held = advanceBoat(start, 2000);
    expect(held).toMatchObject({ x: side * 5, vx: 0 });
    const back = side === 1 ? -1 : 1;
    const leaving = advanceBoat(steerBoat(held, back, 2000), 2050);
    expect(leaving.vx).toBeCloseTo(back * 0.4375, 9);
    expect(leaving.x).toBeCloseTo(side * 4.978125, 9);
  });
});

describe('boat gates on the way', () => {
  it.each(modes)('judges each gate once, on arrival: easy=$easy', (mode) => {
    const start = boat({ easy: mode.easy, x: 2 });
    expect(advanceBoat(start, mode.firstMs - 1).passes).toEqual([]);
    const first = advanceBoat(start, mode.firstMs);
    expect(first.passes).toEqual(['clear']);
    expect(boatScore(first)).toBe(1);
    expect(advanceBoat(first, mode.firstMs + mode.gapMs - 1).passes).toEqual(['clear']);
    // Khe thứ hai ở phía bên kia nên thuyền đứng yên phải va.
    const second = advanceBoat(first, mode.firstMs + mode.gapMs);
    expect(second.passes).toEqual(['clear', 'bump']);
    expect(boatScore(second)).toBe(1);
  });

  // Các cặp số được chọn để phép trừ dấu phẩy động ra đúng bằng dung sai.
  it.each([
    [false, 2, 0.9, 'clear'],
    [false, -2, -0.9, 'clear'],
    [false, 2, 0.899, 'bump'],
    [false, 2, 3.099, 'clear'],
    [false, 2, 3.101, 'bump'],
    [true, 2, 0.3, 'clear'],
    [true, -2, -0.3, 'clear'],
    [true, 2, 0.299, 'bump'],
    [true, 2, 3.699, 'clear'],
    [true, 2, 3.701, 'bump'],
  ] as const)('easy=%s gap %d boat %d is a %s', (easy, gapX, x, pass) => {
    const start = boat({ easy, x, gates: gatesFrom(gapX) });
    expect(advanceBoat(start, easy ? 5000 : 4000).passes).toEqual([pass]);
  });

  it.each([
    [2, -1, 1],
    [2, 4, -1],
    [-2, 1, -1],
    [-2, -4, 1],
  ])('gap %d boat %d: a bump pushes 2 m/s towards the gap', (gapX, x, direction) => {
    const start = boat({ x, gates: gatesFrom(gapX) });
    const bumped = advanceBoat(start, 4000);
    expect(bumped).toMatchObject({ passes: ['bump'], x, vx: direction * 2 });
    expect(advanceBoat(bumped, 4050).x).toBeCloseTo(x + direction * 0.0875, 9);
  });

  it('replaces the speed on a bump but leaves it alone on a clear pass', () => {
    // Đang ép sát bờ trái; khe ở bên phải.
    const bumped = advanceBoat(boat({ x: -5, steer: -1 }), 4000);
    expect(bumped).toMatchObject({ passes: ['bump'], vx: 2, steer: -1 });
    const clear = advanceBoat(boat({ x: 2, timeMs: 3950, vx: 0.8 }), 4000);
    expect(clear.passes).toEqual(['clear']);
    expect(clear.vx).toBeCloseTo(0.7, 9);
  });

  it('does not slow down for a bump', () => {
    const [bumped, clear] = [-2, 2].map((x) => advanceBoat(boat({ x }), 6000));
    expect(bumped?.passes).toEqual(['bump']);
    expect(clear?.passes).toEqual(['clear']);
    expect(bumped?.timeMs).toBe(6000);
    expect(bumped && boatDistanceM(bumped)).toBeCloseTo(30, 9);
  });
});

describe('boat input checks', () => {
  it.each([-1, Number.NaN, Infinity, -Infinity])('rejects elapsed time %s', (elapsedMs) => {
    for (const state of [boat(), boat({ timeMs: 41_200, passes: Array(12).fill('clear') })]) {
      expect(() => advanceBoat(state, elapsedMs)).toThrow(RangeError);
      expect(() => steerBoat(state, 1, elapsedMs)).toThrow(RangeError);
    }
  });

  it.each([2, -2, 0.5, Number.NaN, Infinity])('rejects steer %s', (steer: number) => {
    const start = boat();
    expect(() => steerBoat(start, steer as BoatSteer, 0)).toThrow(RangeError);
  });
});

const stepsArb = fc.array(
  fc.record({
    waitMs: fc.integer({ min: 0, max: 1500 }),
    steer: fc.constantFrom<BoatSteer>(-1, 0, 1),
  }),
  { maxLength: 50 },
);

describe('boat properties', () => {
  it('gives the same result however the time between actions is split', () => {
    fc.assert(
      fc.property(
        seedArb,
        fc.boolean(),
        stepsArb,
        fc.integer({ min: 1, max: 400 }),
        (seed, easy, steps, frameMs) => {
          let direct = createBoat({ easy, gates: boatGates(seed) });
          let framed = direct;
          let at = 0;
          for (const { waitMs, steer } of [...steps, { waitMs: 2000, steer: 0 as const }]) {
            for (let t = at; t < at + waitMs; t += frameMs) framed = advanceBoat(framed, t);
            at += waitMs;
            direct = steerBoat(direct, steer, at);
            framed = steerBoat(framed, steer, at);
          }
          expect(framed).toEqual(direct);
          expect(direct.timeMs).toBe(Math.min(at - (at % 50), easy ? 51_500 : 41_200));
        },
      ),
    );
  });

  it('stays on the river, only ever adds passes and never edits its input', () => {
    fc.assert(
      fc.property(seedArb, fc.boolean(), stepsArb, (seed, easy, steps) => {
        const problems: string[] = [];
        const gates = boatGates(seed);
        let state = deepFreeze(createBoat({ easy, gates }));
        let at = 0;
        for (const { waitMs, steer } of steps) {
          at += waitMs;
          const next = deepFreeze(steerBoat(state, steer, at));
          if (Math.abs(next.x) > 5) problems.push(`boat at ${next.x}`);
          if (Math.abs(next.vx) > 3.5) problems.push(`speed ${next.vx}`);
          const reached = gates.filter((gate) => gate.distM <= boatDistanceM(next)).length;
          if (next.passes.length !== reached) problems.push(`${next.passes.length}/${reached}`);
          if (state.passes.some((pass, i) => next.passes[i] !== pass)) problems.push('rejudged');
          if (boatScore(next) !== next.passes.filter((pass) => pass === 'clear').length)
            problems.push('score is not the clear passes');
          state = next;
        }
        expect(problems).toEqual([]);
      }),
    );
  });
});

/** Lái về targetX(state) mỗi 250 ms, tính cả đoạn thuyền còn trôi sau khi thả tay. */
function playBoat(
  options: { easy: boolean; seed: number },
  targetX: (state: BoatState) => number,
): number {
  let state = createBoat({ easy: options.easy, gates: boatGates(options.seed) });
  // Chặn trên giữ cho code hỏng thành test đỏ thay vì vòng lặp vô tận.
  for (let at = 0; at <= 60_000 && !boatDone(state); at += 250) {
    state = advanceBoat(state, at);
    const offset = targetX(state) - (state.x + state.vx * 0.4);
    state = steerBoat(state, Math.abs(offset) < 0.3 ? 0 : offset > 0 ? 1 : -1, at);
  }
  expect(boatDone(state)).toBe(true);
  return boatScore(state);
}

describe('boat players over 100 seeds', () => {
  it.each(modes)('never pass without steering: easy=$easy', ({ easy }) => {
    const passed = SEEDS.filter(
      (seed) => boatScore(advanceBoat(createBoat({ easy, gates: boatGates(seed) }), 60_000)) >= 6,
    );
    expect(passed).toEqual([]);
  });

  it.each([
    [false, 2.7],
    [false, -2.7],
    [true, 2.7],
    [true, -2.7],
  ])('are never good by staying on one side: easy=%s x=%d', (easy, x) => {
    const good = SEEDS.filter((seed) => playBoat({ easy, seed }, () => x) >= 10);
    expect(good).toEqual([]);
  });

  it.each(modes)('clear all twelve gates by steering to the next one: easy=$easy', ({ easy }) => {
    const imperfect = SEEDS.filter(
      (seed) =>
        playBoat({ easy, seed }, (state) => state.gates[state.passes.length]?.gapX ?? 0) !== 12,
    );
    expect(imperfect).toEqual([]);
  });
});
