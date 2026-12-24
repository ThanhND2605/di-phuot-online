import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  PATCH_CONFIG,
  createPatch,
  dipTube,
  gluePatch,
  patchPressure,
  patchPumpWindow,
  patchScore,
  pickLeak,
  startPump,
  stopPump,
  type LeakZone,
  type PatchState,
} from './patch.ts';
import { advanceRound, createRound, gradeScore, startRound } from './session.ts';

// Contract: dip -> find -> glue -> pump-ready -> pumping -> done, one point each for a
// first-try find, the glued patch and a pump stopped inside the edge-inclusive window.
// The window is measured from the moment pumping starts, not from the start of the round.
// normal (26 s round): 1500-2500 ms; easy (39 s round): 1200-2800 ms.
const modes = [
  { easy: false, limitMs: 26_000, window: { startMs: 1500, endMs: 2500 } },
  { easy: true, limitMs: 39_000, window: { startMs: 1200, endMs: 2800 } },
] as const;
const ZONES: readonly LeakZone[] = [1, 2, 3];
const otherZone = (zone: LeakZone): LeakZone => (zone === 3 ? 1 : ((zone + 1) as LeakZone));

const atFind = (easy: boolean, leakZone: LeakZone = 2) =>
  dipTube(createPatch({ easy, leakZone }), 100);
const atGlue = (easy: boolean) => pickLeak(atFind(easy), 2, 200);
const atPumpReady = (easy: boolean) => gluePatch(atGlue(easy), 300);
const pumping = (easy: boolean, startMs = 1000) => startPump(atPumpReady(easy), startMs);
const pumped = (easy: boolean, heldMs: number, startMs = 1000) =>
  stopPump(pumping(easy, startMs), startMs + heldMs);

type Action = (state: PatchState, elapsedMs: number) => PatchState;
const actions: readonly (readonly [string, Action])[] = [
  ['dip', dipTube],
  ['pick 1', (state, ms) => pickLeak(state, 1, ms)],
  ['pick 2', (state, ms) => pickLeak(state, 2, ms)],
  ['pick 3', (state, ms) => pickLeak(state, 3, ms)],
  ['glue', gluePatch],
  ['start pump', startPump],
  ['stop pump', stopPump],
];

describe('patch round config', () => {
  it('describes three points where only a clean repair is good', () => {
    expect(PATCH_CONFIG).toEqual({
      gameId: 'patch',
      durationMs: 26_000,
      easyTimeScale: 1.5,
      passScore: 2,
      goodScore: 3,
      maxScore: 3,
    });
    expect([0, 1, 2, 3].map((score) => gradeScore(PATCH_CONFIG, score))).toEqual([
      'low',
      'low',
      'pass',
      'good',
    ]);
  });

  it.each(modes)('fits the shared round limits: easy=$easy', ({ easy, limitMs }) => {
    expect(createRound(PATCH_CONFIG, { easy }).limitMs).toBe(limitMs);
  });
});

describe.each(modes)('patch steps, easy=$easy', ({ easy, limitMs, window }) => {
  const { startMs, endMs } = window;

  it('walks dip, find, glue and pump, scoring one point after each skill step', () => {
    const steps = [
      createPatch({ easy, leakZone: 2 }),
      atFind(easy),
      atGlue(easy),
      atPumpReady(easy),
      pumping(easy),
      pumped(easy, 2000),
    ];
    expect(steps.map((state) => state.phase)).toEqual([
      'dip',
      'find',
      'glue',
      'pump-ready',
      'pumping',
      'done',
    ]);
    expect(steps.map(patchScore)).toEqual([0, 0, 1, 2, 2, 3]);
  });

  it.each(ZONES)('finds the leak in zone %i on the first try', (zone) => {
    const found = pickLeak(atFind(easy, zone), zone, 200);
    expect(found.phase).toBe('glue');
    expect(patchScore(found)).toBe(1);
  });

  it.each(ZONES)('lets zone %i be retried after wrong guesses, without the find point', (zone) => {
    const first = otherZone(zone);
    let state = pickLeak(atFind(easy, zone), first, 200);
    expect(state.phase).toBe('find');
    state = pickLeak(state, first, 250);
    state = pickLeak(state, otherZone(first), 300);
    expect(state.phase).toBe('find');
    expect(patchScore(state)).toBe(0);
    state = pickLeak(state, zone, 400);
    expect(state.phase).toBe('glue');
    expect(patchScore(state)).toBe(0);
    const done = stopPump(startPump(gluePatch(state, 500), 1000), 3000);
    expect(done.phase).toBe('done');
    expect(patchScore(done)).toBe(2);
    expect(gradeScore(PATCH_CONFIG, patchScore(done))).toBe('pass');
  });

  it('exposes the pump window', () => {
    expect(patchPumpWindow(easy)).toEqual(window);
  });

  it.each([
    ['opening edge', startMs, 3],
    ['closing edge', endMs, 3],
    ['just under', startMs - 1, 2],
    ['just over', endMs + 1, 2],
    ['far over', endMs + 5000, 2],
    ['instantly', 0, 2],
  ])('scores the pump stopped at the %s', (_, heldMs, score) => {
    const done = pumped(easy, heldMs);
    expect(done.phase).toBe('done');
    expect(patchScore(done)).toBe(score);
  });

  it('names the pressure so the cue does not rely on colour or sound', () => {
    const state = pumping(easy);
    const cue = (heldMs: number) => patchPressure(state, 1000 + heldMs);
    expect([0, startMs - 1, startMs, endMs, endMs + 1].map(cue)).toEqual([
      'under',
      'under',
      'ok',
      'ok',
      'over',
    ]);
  });

  it('times the pump from its own start, even late in the round', () => {
    expect(patchScore(pumped(easy, 2000, 20_000))).toBe(3);
  });

  it('gives no pump point to someone mashing the same button', () => {
    const done = pumped(easy, 100, 400);
    expect(done.phase).toBe('done');
    expect(patchScore(done)).toBe(2);
  });

  it.each([
    ['dip', () => createPatch({ easy, leakZone: 2 }), ['dip']],
    ['find', () => atFind(easy), ['pick 1', 'pick 2', 'pick 3']],
    ['glue', () => atGlue(easy), ['glue']],
    ['pump-ready', () => atPumpReady(easy), ['start pump']],
    ['pumping', () => pumping(easy), ['stop pump']],
    ['done', () => pumped(easy, 2000), []],
  ] as const)('ignores actions that do not belong to the %s phase', (phase, build, allowed) => {
    const state = build();
    expect(state.phase).toBe(phase);
    for (const [name, action] of actions) {
      if ((allowed as readonly string[]).includes(name)) continue;
      expect(action(state, 4000), name).toEqual(state);
    }
  });

  it.each([
    ['dip', () => createPatch({ easy, leakZone: 2 })],
    ['find', () => atFind(easy)],
    ['glue', () => atGlue(easy)],
    ['pump-ready', () => atPumpReady(easy)],
    ['pumping', () => pumping(easy, limitMs - 2000)],
  ])('scores nothing more once time is up in the %s phase', (_, build) => {
    const state = build();
    for (const late of [limitMs, limitMs + 1, limitMs * 10]) {
      for (const [name, action] of actions) expect(action(state, late), name).toEqual(state);
    }
  });

  it.each([-1, Number.NaN, Infinity])('rejects elapsed time %s', (elapsedMs) => {
    const fresh = createPatch({ easy, leakZone: 2 });
    for (const [, action] of actions) {
      expect(() => action(fresh, elapsedMs)).toThrow(RangeError);
    }
    expect(() => patchPressure(pumping(easy), elapsedMs)).toThrow(RangeError);
  });

  it('does not mutate earlier states', () => {
    const states = [atFind(easy), atGlue(easy), atPumpReady(easy), pumping(easy)];
    const before = JSON.stringify(states);
    pickLeak(states[0]!, 1, 500);
    pickLeak(states[0]!, 2, 500);
    gluePatch(states[1]!, 500);
    startPump(states[2]!, 500);
    stopPump(states[3]!, 3000);
    expect(JSON.stringify(states)).toBe(before);
  });

  it('finishes the shared round with a good grade after a clean repair', () => {
    const running = startRound(createRound(PATCH_CONFIG, { easy }), {
      placeId: 'place',
      clockMin: 600,
    }).state;
    const step = advanceRound(running, {
      elapsedMs: limitMs,
      score: patchScore(pumped(easy, 2000)),
    });
    expect(step.emitted).toMatchObject({ type: 'result', gameId: 'patch', grade: 'good' });
  });

  it('never loses points, leaves the range or reopens a finished repair', () => {
    const step = fc.record({
      action: fc.integer({ min: 0, max: actions.length - 1 }),
      elapsedMs: fc.integer({ min: 0, max: limitMs * 2 }),
    });
    fc.assert(
      fc.property(fc.constantFrom(...ZONES), fc.array(step, { maxLength: 60 }), (zone, raw) => {
        let state = createPatch({ easy, leakZone: zone });
        for (const { action, elapsedMs } of [...raw].sort((a, b) => a.elapsedMs - b.elapsedMs)) {
          const next = actions[action]![1](state, elapsedMs);
          expect(patchScore(next)).toBeGreaterThanOrEqual(patchScore(state));
          expect(patchScore(next)).toBeLessThanOrEqual(PATCH_CONFIG.maxScore);
          if (state.phase === 'done') expect(next).toEqual(state);
          state = next;
        }
      }),
    );
  });
});

it('gives easy mode a wider pump window for the same timing error', () => {
  // 700 ms before the middle of the window: outside normal, inside easy.
  expect(patchScore(pumped(false, 1300))).toBe(2);
  expect(patchScore(pumped(true, 1300))).toBe(3);
});
