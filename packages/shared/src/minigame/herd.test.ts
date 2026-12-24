import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createRound, type MiniGameConfig } from './session.ts';

type GoatMode = 'graze' | 'run' | 'startled' | 'across';
type HerdSteer = -1 | 0 | 1;
interface Goat {
  readonly x: number;
  readonly y: number;
  readonly driftMps: number;
  readonly mode: GoatMode;
  readonly untilMs: number;
}
interface HerdState {
  readonly easy: boolean;
  readonly timeMs: number;
  readonly bikeX: number;
  readonly steer: HerdSteer;
  readonly lastHornMs: number | null;
  readonly goats: readonly Goat[];
  readonly rngSeed: number;
}
interface HerdModule {
  readonly HERD_CONFIG: MiniGameConfig;
  readonly HERD_FIELD: { readonly halfWidthM: number; readonly roadM: number };
  readonly HERD_HORN_COOLDOWN_MS: number;
  createHerd(options: { easy: boolean; seed: number }): HerdState;
  advanceHerd(state: HerdState, elapsedMs: number): HerdState;
  steerHerd(state: HerdState, steer: HerdSteer, elapsedMs: number): HerdState;
  honkHerd(state: HerdState, elapsedMs: number): HerdState;
  herdReachM(easy: boolean): number;
  herdHornReady(state: HerdState): boolean;
  herdScore(state: HerdState): number;
  herdDone(state: HerdState): boolean;
}

// tại sao: đường dẫn nằm trong biến để typecheck vẫn chạy được khi herd.ts chưa có.
const modulePath = './herd.ts';
let loadError: unknown;
const mod = (await import(modulePath).catch((error: unknown) => {
  loadError = error;
  return {};
})) as Partial<HerdModule>;

function need<K extends keyof HerdModule>(name: K): HerdModule[K] {
  const value = mod[name];
  if (value === undefined) {
    throw new Error(`herd.ts does not export ${name}: ${String(loadError)}`);
  }
  return value as HerdModule[K];
}

const createHerd: HerdModule['createHerd'] = (options) => need('createHerd')(options);
const advanceHerd: HerdModule['advanceHerd'] = (state, at) => need('advanceHerd')(state, at);
const steerHerd: HerdModule['steerHerd'] = (state, steer, at) =>
  need('steerHerd')(state, steer, at);
const honkHerd: HerdModule['honkHerd'] = (state, at) => need('honkHerd')(state, at);
const herdHornReady: HerdModule['herdHornReady'] = (state) => need('herdHornReady')(state);
const herdScore: HerdModule['herdScore'] = (state) => need('herdScore')(state);
const herdDone: HerdModule['herdDone'] = (state) => need('herdDone')(state);

const modes = [
  { easy: false, limitMs: 45_000, reachM: 1.5 },
  { easy: true, limitMs: 58_500, reachM: 2.2 },
] as const;
const SEEDS = Array.from({ length: 100 }, (_, i) => i * 7919 + 1);
const seedArb = fc.integer({ min: 0, max: 0xffff_ffff });

/** Đàn có các con đầu được đặt tay; những con còn lại đã qua đường nên không gây nhiễu. */
function herdWith(goats: readonly Partial<Goat>[], patch: Partial<HerdState> = {}): HerdState {
  const start = createHerd({ easy: false, seed: 1 });
  return {
    ...start,
    ...patch,
    goats: start.goats.map((goat, i) => {
      const placed = goats[i];
      return placed === undefined
        ? { ...goat, y: 10, mode: 'across' as const }
        : { ...goat, x: 0, driftMps: 0, ...placed };
    }),
  };
}
const goatAt = (state: HerdState, index = 0): Goat => {
  const goat = state.goats[index];
  if (goat === undefined) throw new Error(`No goat ${index}`);
  return goat;
};

/** Đóng băng cả cây: hàm nào sửa state đầu vào sẽ ném TypeError ngay tại chỗ sửa. */
function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
  return value;
}

describe('herd constants', () => {
  it('describes eight goats where four pass and seven are good', () => {
    expect(need('HERD_CONFIG')).toEqual({
      gameId: 'herd',
      durationMs: 45_000,
      easyTimeScale: 1.3,
      passScore: 4,
      goodScore: 7,
      maxScore: 8,
    });
    expect(need('HERD_FIELD')).toEqual({ halfWidthM: 6, roadM: 10 });
    expect(need('HERD_HORN_COOLDOWN_MS')).toBe(500);
  });

  it.each(modes)('has its time limit and horn reach: easy=$easy', ({ easy, limitMs, reachM }) => {
    expect(createRound(need('HERD_CONFIG'), { easy }).limitMs).toBe(limitMs);
    expect(need('herdReachM')(easy)).toBe(reachM);
  });
});

describe('createHerd', () => {
  it.each(modes)('starts still, with the horn ready: easy=$easy', ({ easy }) => {
    const start = createHerd({ easy, seed: 5 });
    expect(start).toMatchObject({ easy, timeMs: 0, bikeX: 0, steer: 0, lastHornMs: null });
    expect(herdHornReady(start)).toBe(true);
    expect(herdScore(start)).toBe(0);
    expect(herdDone(start)).toBe(false);
  });

  it('puts goat i grazing at the near edge, inside slot i of eight', () => {
    fc.assert(
      fc.property(seedArb, (seed) => {
        const { goats } = createHerd({ easy: false, seed });
        expect(goats).toHaveLength(8);
        goats.forEach((goat, i) => {
          expect(goat.y).toBe(0);
          expect(goat.mode).toBe('graze');
          expect(goat.x).toBeGreaterThanOrEqual(-6 + 1.5 * i);
          expect(goat.x).toBeLessThanOrEqual(-4.5 + 1.5 * i);
          expect(Math.abs(goat.driftMps)).toBeLessThanOrEqual(0.5);
        });
      }),
    );
  });

  it('repeats the herd for a seed, in either mode, and varies it between seeds', () => {
    const herds = SEEDS.map((seed) => createHerd({ easy: false, seed }));
    expect(SEEDS.map((seed) => createHerd({ easy: false, seed }))).toEqual(herds);
    expect(SEEDS.map((seed) => createHerd({ easy: true, seed }).goats)).toEqual(
      herds.map((herd) => herd.goats),
    );
    const layouts = new Set(herds.map((herd) => JSON.stringify(herd.goats.map((g) => g.x))));
    const drifts = new Set(herds.map((herd) => JSON.stringify(herd.goats.map((g) => g.driftMps))));
    expect(layouts.size).toBe(100);
    expect(drifts.size).toBe(100);
  });
});

describe('herd bike', () => {
  it.each([
    [1, 5],
    [-1, -5],
    [0, 0],
  ] as const)('moves 5 m/s for steer %i', (steer, bikeX) => {
    const state = advanceHerd(steerHerd(herdWith([{}]), steer, 0), 1000);
    expect(state.steer).toBe(steer);
    expect(state.bikeX).toBeCloseTo(bikeX, 9);
  });

  it.each([1, -1] as const)('stops at the edge of the field for steer %i', (steer) => {
    const state = advanceHerd(steerHerd(herdWith([{}]), steer, 0), 3000);
    expect(state.bikeX).toBe(steer * 6);
    // Quay đầu là rời mép ngay, không phải trả lại quãng đã lái quá.
    const back = steer === 1 ? -1 : 1;
    expect(advanceHerd(steerHerd(state, back, 3000), 3200).bikeX).toBeCloseTo(steer * 5, 9);
  });

  it('advances with the old steer first, then steers', () => {
    const right = steerHerd(herdWith([{}]), 1, 0);
    const left = steerHerd(right, -1, 400);
    expect(left).toMatchObject({ timeMs: 400, steer: -1 });
    expect(left.bikeX).toBeCloseTo(2, 9);
    expect(advanceHerd(left, 600).bikeX).toBeCloseTo(1, 9);
  });
});

describe('herd time', () => {
  it('moves in whole 50 ms steps and keeps the same object between them', () => {
    const start = herdWith([{}]);
    expect(advanceHerd(start, 0)).toBe(start);
    expect(advanceHerd(start, 49)).toBe(start);
    expect(advanceHerd(start, 50).timeMs).toBe(50);
    const later = advanceHerd(start, 1099);
    expect(later.timeMs).toBe(1050);
    expect(advanceHerd(later, 1099)).toBe(later);
    expect(advanceHerd(later, 200)).toBe(later);
  });

  it('still changes steer between steps or with an older time, without moving', () => {
    const later = advanceHerd(herdWith([{}]), 1000);
    expect(steerHerd(later, 1, 1049)).toEqual({ ...later, steer: 1 });
    expect(steerHerd(later, -1, 300)).toEqual({ ...later, steer: -1 });
    expect(steerHerd(later, 0, 1049)).toBe(later);
  });

  it.each(modes)('stops at the time limit: easy=$easy', ({ easy, limitMs }) => {
    const start = createHerd({ easy, seed: 3 });
    expect(advanceHerd(start, limitMs - 1).timeMs).toBe(limitMs - 50);
    const end = advanceHerd(start, limitMs + 9999);
    expect(end.timeMs).toBe(limitMs);
    expect(end).toEqual(advanceHerd(start, limitMs));
    expect(herdDone(end)).toBe(false);
    expect(advanceHerd(end, limitMs + 20_000)).toBe(end);
  });

  it('stops as soon as the eighth goat is across', () => {
    const honked = honkHerd(herdWith([{ y: 9.85 }]), 0);
    const before = advanceHerd(honked, 50);
    expect(herdScore(before)).toBe(7);
    expect(herdDone(before)).toBe(false);
    const done = advanceHerd(honked, 5000);
    expect(done.timeMs).toBe(100);
    expect(herdScore(done)).toBe(8);
    expect(herdDone(done)).toBe(true);
    expect(advanceHerd(done, 9000)).toBe(done);
  });
});

describe('grazing goats', () => {
  it('drift sideways only', () => {
    const state = advanceHerd(
      herdWith([
        { x: 1, y: 3.2, driftMps: 0.5 },
        { x: 1, y: 0, driftMps: -0.3 },
      ]),
      2000,
    );
    expect(goatAt(state, 0)).toMatchObject({ y: 3.2, mode: 'graze', driftMps: 0.5 });
    expect(goatAt(state, 0).x).toBeCloseTo(2, 9);
    expect(goatAt(state, 1)).toMatchObject({ y: 0, mode: 'graze', driftMps: -0.3 });
    expect(goatAt(state, 1).x).toBeCloseTo(0.4, 9);
  });

  it.each([1, -1])('turn round at the edge on side %i', (side) => {
    const start = herdWith([{ x: side * 5.99, driftMps: side * 0.5 }]);
    const edge = goatAt(advanceHerd(start, 50));
    expect(edge.x).toBe(side * 6);
    expect(edge.driftMps).toBe(side * -0.5);
    expect(goatAt(advanceHerd(start, 1050)).x).toBeCloseTo(side * 5.5, 9);
  });
});

describe('herd horn', () => {
  it.each(modes)('reaches exactly $reachM m either side: easy=$easy', ({ easy, reachM }) => {
    const xs = [reachM, -reachM, reachM + 0.001, -reachM - 0.001, 0];
    const start = herdWith(
      xs.map((x) => ({ x })),
      { easy },
    );
    const honked = honkHerd(start, 0);
    expect(honked.goats.slice(0, 5).map((goat) => goat.mode)).toEqual([
      'run',
      'run',
      'graze',
      'graze',
      'run',
    ]);
    expect(honked.lastHornMs).toBe(0);
  });

  it('measures the reach from the bike, not from the middle of the field', () => {
    const honked = honkHerd(herdWith([{ x: 4.5 }, { x: 0 }], { bikeX: 3 }), 0);
    expect(goatAt(honked, 0).mode).toBe('run');
    expect(goatAt(honked, 1).mode).toBe('graze');
  });

  it('moves the bike and the goats before it sounds', () => {
    // Lúc 0 ms con dê ngoài tầm; đến 200 ms xe đã tới x = 1.
    const riding = steerHerd(herdWith([{ x: 2.4 }]), 1, 0);
    expect(goatAt(honkHerd(riding, 0)).mode).toBe('graze');
    const honked = honkHerd(riding, 230);
    expect(honked).toMatchObject({ timeMs: 200, lastHornMs: 200, steer: 1 });
    expect(goatAt(honked)).toMatchObject({ mode: 'run', y: 0 });
  });

  it('is ready again after exactly 500 ms', () => {
    // Cả tám con đều ngoài tầm, để lần bấm đầu chắc chắn hụt.
    const far = herdWith(Array.from({ length: 8 }, () => ({ x: 5 })));
    const honked = honkHerd(far, 0);
    expect(honked).toEqual({ ...far, lastHornMs: 0 });
    expect(herdHornReady(honked)).toBe(false);
    expect(herdHornReady(advanceHerd(honked, 499))).toBe(false);
    expect(herdHornReady(advanceHerd(honked, 500))).toBe(true);
    // Hụt vẫn tính hồi còi, và bấm khi chưa hồi không lùi thêm giờ hồi.
    const early = honkHerd(honked, 499);
    expect(early).toEqual(advanceHerd(honked, 499));
    expect(early.lastHornMs).toBe(0);
    expect(honkHerd(early, 500).lastHornMs).toBe(500);
  });

  it('does nothing to goats while it is recovering', () => {
    const honked = honkHerd(herdWith([{ x: 0 }, { x: 1 }]), 0);
    expect(
      honkHerd(honked, 450)
        .goats.slice(0, 2)
        .map((goat) => goat.mode),
    ).toEqual(['run', 'run']);
  });

  it('does nothing once every goat is across', () => {
    const done = herdWith([]);
    expect(herdDone(done)).toBe(true);
    expect(honkHerd(done, 1000)).toEqual(done);
  });

  it.each(modes)('sends a grazing goat 3.2 m in one run: easy=$easy', ({ easy }) => {
    const honked = honkHerd(herdWith([{ x: 1, y: 2, driftMps: 0.4 }], { easy }), 0);
    const running = goatAt(advanceHerd(honked, 1550));
    expect(running).toMatchObject({ mode: 'run', x: 1 });
    expect(running.y).toBeCloseTo(5.1, 9);
    expect(goatAt(advanceHerd(honked, 1600)).y).toBeCloseTo(5.2, 9);
    const after = goatAt(advanceHerd(honked, 1650));
    expect(after.mode).toBe('graze');
    expect(after.y).toBeCloseTo(5.2, 9);
    expect(goatAt(advanceHerd(honked, 5000)).y).toBeCloseTo(5.2, 9);
  });

  it('startles a running goat back for 1200 ms, and a third honk changes nothing', () => {
    const running = honkHerd(herdWith([{ y: 5 }]), 0);
    const startled = honkHerd(running, 500);
    expect(goatAt(startled).mode).toBe('startled');
    expect(goatAt(startled).y).toBeCloseTo(6, 9);
    const again = honkHerd(startled, 1000);
    expect(again.lastHornMs).toBe(1000);
    for (const state of [startled, again]) {
      const falling = goatAt(advanceHerd(state, 1650));
      expect(falling.mode).toBe('startled');
      expect(falling.y).toBeCloseTo(2.55, 9);
      const after = goatAt(advanceHerd(state, 1750));
      expect(after.mode).toBe('graze');
      expect(after.y).toBeCloseTo(2.4, 9);
    }
  });

  it('never startles a goat back past the near edge', () => {
    const startled = honkHerd(honkHerd(herdWith([{ y: 0 }]), 0), 500);
    expect(goatAt(startled).y).toBeCloseTo(1, 9);
    expect(goatAt(advanceHerd(startled, 1000)).y).toBe(0);
    expect(goatAt(advanceHerd(startled, 1750))).toMatchObject({ y: 0, mode: 'graze' });
  });

  it('leaves a running goat alone in easy mode, without a longer run', () => {
    const running = honkHerd(herdWith([{ y: 0 }], { easy: true }), 0);
    const again = honkHerd(running, 500);
    expect(again.lastHornMs).toBe(500);
    expect(again.goats).toEqual(advanceHerd(running, 500).goats);
    const after = goatAt(advanceHerd(again, 1650));
    expect(after.mode).toBe('graze');
    expect(after.y).toBeCloseTo(3.2, 9);
  });

  it('lets a goat that ran out of time graze until it is called again', () => {
    const first = advanceHerd(honkHerd(herdWith([{ y: 0 }]), 0), 1650);
    const second = honkHerd({ ...first, bikeX: goatAt(first).x }, 1650);
    expect(goatAt(second).mode).toBe('run');
    expect(goatAt(advanceHerd(second, 2650)).y).toBeCloseTo(5.2, 9);
  });

  it('gives a fresh drift from rngSeed after a run', () => {
    const calm = Array.from({ length: 8 }, (_, i) => ({ x: i * 0.1, driftMps: 0.123 }));
    const driftsFrom = (rngSeed: number): number[] =>
      advanceHerd(honkHerd(herdWith(calm, { rngSeed }), 0), 1650).goats.map(
        (goat) => goat.driftMps,
      );
    const drifts = driftsFrom(11);
    expect(drifts.filter((drift) => Math.abs(drift) > 0.5)).toEqual([]);
    expect(drifts).not.toContain(0.123);
    expect(new Set(drifts).size).toBe(8);
    expect(driftsFrom(11)).toEqual(drifts);
    expect(driftsFrom(12)).not.toEqual(drifts);
  });
});

describe('goats across the road', () => {
  it('finish at exactly 10 m, count once and never change again', () => {
    const start = herdWith([{ y: 9.95 }, { x: 5, y: 0 }]);
    expect(herdScore(start)).toBe(6);
    const crossed = advanceHerd(honkHerd(start, 0), 50);
    expect(goatAt(crossed)).toMatchObject({ x: 0, y: 10, mode: 'across' });
    expect(herdScore(crossed)).toBe(7);
    const later = honkHerd(crossed, 10_000);
    expect(later.lastHornMs).toBe(10_000);
    expect(goatAt(advanceHerd(later, 20_000))).toEqual(goatAt(crossed));
  });
});

describe('herd input checks', () => {
  it.each([-1, Number.NaN, Infinity, -Infinity])('rejects elapsed time %s', (elapsedMs) => {
    for (const state of [createHerd({ easy: false, seed: 1 }), herdWith([])]) {
      expect(() => advanceHerd(state, elapsedMs)).toThrow(RangeError);
      expect(() => steerHerd(state, 1, elapsedMs)).toThrow(RangeError);
      expect(() => honkHerd(state, elapsedMs)).toThrow(RangeError);
    }
  });

  it.each([2, -2, 0.5, Number.NaN, Infinity])('rejects steer %s', (steer: number) => {
    const start = createHerd({ easy: false, seed: 1 });
    expect(() => steerHerd(start, steer as HerdSteer, 0)).toThrow(RangeError);
  });
});

interface Step {
  readonly waitMs: number;
  readonly action: HerdSteer | 'honk';
}
const stepsArb: fc.Arbitrary<Step[]> = fc.array(
  fc.record({
    waitMs: fc.integer({ min: 0, max: 900 }),
    action: fc.constantFrom<HerdSteer | 'honk'>(-1, 0, 1, 'honk', 'honk', 'honk'),
  }),
  { maxLength: 50 },
);
const act = (state: HerdState, action: Step['action'], at: number): HerdState =>
  action === 'honk' ? honkHerd(state, at) : steerHerd(state, action, at);

describe('herd properties', () => {
  it('gives the same result however the time between actions is split', () => {
    fc.assert(
      fc.property(
        seedArb,
        fc.boolean(),
        stepsArb,
        fc.integer({ min: 1, max: 400 }),
        (seed, easy, steps, frameMs) => {
          let direct = createHerd({ easy, seed });
          let framed = direct;
          let at = 0;
          for (const { waitMs, action } of [...steps, { waitMs: 2000, action: 'honk' as const }]) {
            for (let t = at; t < at + waitMs; t += frameMs) framed = advanceHerd(framed, t);
            at += waitMs;
            direct = act(direct, action, at);
            framed = act(framed, action, at);
          }
          expect(framed).toEqual(direct);
          expect(direct.timeMs).toBe(Math.min(at - (at % 50), easy ? 58_500 : 45_000));
        },
      ),
    );
  });

  it('keeps everything on the field, never takes a goat back and never edits its input', () => {
    fc.assert(
      fc.property(seedArb, fc.boolean(), stepsArb, (seed, easy, steps) => {
        const problems: string[] = [];
        let state = deepFreeze(createHerd({ easy, seed }));
        let at = 0;
        for (const { waitMs, action } of steps) {
          at += waitMs;
          const next = deepFreeze(act(deepFreeze(advanceHerd(state, at)), action, at));
          if (Math.abs(next.bikeX) > 6) problems.push(`bike at ${next.bikeX}`);
          if (next.timeMs % 50 !== 0) problems.push(`time ${next.timeMs}`);
          next.goats.forEach((goat, i) => {
            if (Math.abs(goat.x) > 6 || goat.y < 0 || goat.y > 10) problems.push(`goat ${i} out`);
            if ((goat.mode === 'across') !== (goat.y === 10)) problems.push(`goat ${i} at 10`);
            if (Math.abs(goat.driftMps) > 0.5) problems.push(`goat ${i} drift`);
          });
          if (herdScore(next) < herdScore(state)) problems.push('score fell');
          if (herdScore(next) !== next.goats.filter((goat) => goat.mode === 'across').length)
            problems.push('score is not the goats across');
          state = next;
        }
        expect(problems).toEqual([]);
      }),
    );
  });
});

type Bot = (state: HerdState, at: number) => HerdState;
function playHerd(start: HerdState, everyMs: number, bot: Bot): number {
  const { limitMs } = createRound(need('HERD_CONFIG'), { easy: start.easy });
  let state = start;
  for (let at = 0; at < limitMs && !herdDone(state); at += everyMs) {
    state = bot(advanceHerd(state, at), at);
  }
  return herdScore(advanceHerd(state, limitMs));
}

/** Người chơi có ngắm: tới giữa cụm dê đông nhất rồi mới bấm, và không làm dê đang chạy giật mình. */
const aimBot: Bot = (state, at) => {
  const reachM = need('herdReachM')(state.easy);
  const xs = state.goats.filter((goat) => goat.mode === 'graze').map((goat) => goat.x);
  let target = state.bikeX;
  let most = 0;
  for (const left of xs) {
    const group = xs.filter((x) => x >= left && x <= left + 1.2 * reachM);
    const centre = (left + Math.max(...group)) / 2;
    const nearer = Math.abs(centre - state.bikeX) < Math.abs(target - state.bikeX);
    if (group.length > most || (group.length === most && nearer)) {
      most = group.length;
      target = centre;
    }
  }
  const offset = target - state.bikeX;
  // Một quyết định đi 1,5 m, nên lệch dưới nửa quãng đó thì dừng là gần nhất có thể.
  if (Math.abs(offset) > 0.75) return steerHerd(state, offset > 0 ? 1 : -1, at);
  const stopped = steerHerd(state, 0, at);
  const wouldStartle = state.goats.some(
    (goat) => goat.mode === 'run' && Math.abs(goat.x - state.bikeX) <= reachM,
  );
  return most > 0 && !wouldStartle ? honkHerd(stopped, at) : stopped;
};

describe('herd players over 100 seeds', () => {
  it.each(modes)('scores nothing without the horn: easy=$easy', ({ easy }) => {
    const scored = SEEDS.filter(
      (seed) =>
        playHerd(createHerd({ easy, seed }), 2400, (state, at) =>
          steerHerd(state, (at / 2400) % 2 === 0 ? 1 : -1, at),
        ) > 0,
    );
    expect(scored).toEqual([]);
  });

  it.each([0, -4.5, 3])('scores nothing for mashing the horn while parked at %d m', (bikeX) => {
    const scored = SEEDS.filter(
      (seed) => playHerd({ ...createHerd({ easy: false, seed }), bikeX }, 100, honkHerd) > 0,
    );
    expect(scored).toEqual([]);
  });

  // tại sao: đo 10.000 ván thấy khoảng 0,1% đạt good nhờ may; đòi đúng 0 thì code đúng luật vẫn có
  // thể đỏ chỉ vì thứ tự rút số ngẫu nhiên.
  it('reaches good on at most 2 of 100 seeds by sweeping and mashing the horn', () => {
    const good = SEEDS.filter(
      (seed) =>
        playHerd(createHerd({ easy: false, seed }), 100, (state, at) =>
          honkHerd(steerHerd(state, Math.floor(at / 2400) % 2 === 0 ? 1 : -1, at), at),
        ) >= 7,
    );
    expect(good.length).toBeLessThanOrEqual(2);
  });

  it.each(modes)('is good for a player who aims, on at least 95 seeds: easy=$easy', ({ easy }) => {
    const good = SEEDS.filter((seed) => playHerd(createHerd({ easy, seed }), 300, aimBot) >= 7);
    expect(good.length).toBeGreaterThanOrEqual(95);
  });
});
