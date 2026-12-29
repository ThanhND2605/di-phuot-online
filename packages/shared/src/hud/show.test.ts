import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createHudShow, stepHudShow } from './show.ts';
import type { HudLevel, HudLevels, HudShow, HudShowInput } from './show.ts';

const ALL = ['fuelL', 'stamina', 'satiety', 'hydration'] as const;
const fine: HudLevels = { fuelL: 'ok', stamina: 'ok', satiety: 'ok', hydration: 'ok' };
const riding: HudShowInput = { dtS: 0.1, speedKmh: 40, gas: true, levels: fine };
const standing: HudShowInput = { ...riding, speedKmh: 0, gas: false };

/** Steps for a while with the same readings. */
function run(state: HudShow, input: Partial<HudShowInput>, seconds = 0.1): HudShow {
  const full = { ...riding, ...input };
  for (let i = 0; i < Math.round(seconds / full.dtS); i++) state = stepHudShow(state, full);
  return state;
}
const onTheRoad = () => run(createHudShow(), {}, 5);

describe('what the ride screen shows', () => {
  it('shows everything before the trip starts and no gauge while all is well on the road', () => {
    expect(createHudShow()).toMatchObject({ atRest: true, shown: ALL });
    expect(run(createHudShow(), standing)).toMatchObject({ atRest: true, shown: ALL });
    expect(onTheRoad()).toMatchObject({ atRest: false, shown: [] });
  });

  it('clears the screen the moment the rider gives gas, even before the bike moves', () => {
    expect(run(createHudShow(), { speedKmh: 0, gas: true })).toMatchObject({
      atRest: false,
      shown: [],
    });
  });

  it('counts a stop only after half a second, so a short halt does not flash', () => {
    const halt = run(onTheRoad(), standing, 0.4);
    expect(halt.atRest).toBe(false);
    expect(run(halt, {}, 0.1).atRest).toBe(false);
    expect(run(run(halt, {}, 0.1), standing, 0.4).atRest).toBe(false);
    expect(run(halt, standing, 0.2)).toMatchObject({ atRest: true, shown: ALL });
  });

  it('does not change its mind while the bike creeps', () => {
    const creeping = { speedKmh: 3, gas: false };
    expect(run(onTheRoad(), creeping, 5).atRest).toBe(false);
    const rest = run(onTheRoad(), standing, 1);
    expect(run(rest, creeping, 5).atRest).toBe(true);
    // Rolling off downhill needs no gas.
    expect(run(rest, { speedKmh: 5, gas: false }).atRest).toBe(false);
  });

  it.each(ALL)('tells for six seconds that %s has just dropped a level', (resource) => {
    const levels = { ...fine, [resource]: 'warn' };
    const told = run(onTheRoad(), { levels });
    expect(told.shown).toEqual([resource]);
    expect(run(told, { levels }, 5.7).shown).toEqual([resource]);
    expect(run(told, { levels }, 6.1).shown).toEqual([]);
  });

  it.each(ALL)('keeps %s on the screen for as long as it is low', (resource) => {
    const low = run(onTheRoad(), { levels: { ...fine, [resource]: 'low' } }, 300);
    expect(low.shown).toEqual([resource]);
    // Filled up: nothing left to say.
    expect(run(low, {}).shown).toEqual([]);
  });

  it('tells again when a level that was told keeps falling', () => {
    const warned = run(onTheRoad(), { levels: { ...fine, hydration: 'warn' } }, 20);
    expect(warned.shown).toEqual([]);
    expect(run(warned, { levels: { ...fine, hydration: 'low' } }).shown).toEqual(['hydration']);
  });

  it('says nothing when a level rises', () => {
    const levels = { ...fine, satiety: 'low' } as const;
    const hungry = run(onTheRoad(), { levels }, 20);
    expect(run(hungry, { levels: { ...fine, satiety: 'warn' } }).shown).toEqual([]);
  });

  it('does not blink when a value wavers around a limit', () => {
    // Around half: told once, and once more only after a minute.
    let state = run(onTheRoad(), { levels: { ...fine, stamina: 'warn' } }, 7);
    for (let i = 0; i < 20; i++) {
      state = run(state, {}, 1);
      expect(state.shown).toEqual([]);
      state = run(state, { levels: { ...fine, stamina: 'warn' } }, 1);
      expect(state.shown).toEqual([]);
    }
    state = run(run(state, {}, 30), { levels: { ...fine, stamina: 'warn' } });
    expect(state.shown).toEqual(['stamina']);
    // Around low: stays there without a gap.
    state = run(onTheRoad(), { levels: { ...fine, stamina: 'low' } }, 0.5);
    for (let i = 0; i < 10; i++) {
      state = run(state, { levels: { ...fine, stamina: 'warn' } }, 0.5);
      expect(state.shown).toEqual(['stamina']);
      state = run(state, { levels: { ...fine, stamina: 'low' } }, 0.5);
      expect(state.shown).toEqual(['stamina']);
    }
  });

  it('takes the first reading as it is: only a low one is worth a word', () => {
    const levels = { ...fine, fuelL: 'warn', satiety: 'low' } as const;
    expect(run(createHudShow(), { levels }).shown).toEqual(['satiety']);
    // Readings that come late or go missing are no news either.
    const blind = run(createHudShow(), { levels: {} }, 2);
    expect(blind.shown).toEqual([]);
    expect(run(blind, { levels }).shown).toEqual(['satiety']);
  });

  it('shows all gauges all the time to riders who asked for it', () => {
    const always = run(onTheRoad(), { always: true });
    expect(always).toMatchObject({ atRest: false, shown: ALL });
    expect(run(always, { always: false }).shown).toEqual([]);
  });

  it('stands still while the game is paused, and refuses broken numbers', () => {
    const told = run(onTheRoad(), { levels: { ...fine, fuelL: 'warn' } });
    let paused = told;
    for (let i = 0; i < 1000; i++)
      paused = stepHudShow(paused, { ...riding, dtS: 0, levels: { ...fine, fuelL: 'warn' } });
    expect(paused.shown).toEqual(['fuelL']);
    for (const bad of [-0.1, NaN, Infinity]) {
      expect(() => stepHudShow(told, { ...riding, dtS: bad })).toThrow(RangeError);
      expect(() => stepHudShow(told, { ...riding, speedKmh: bad })).toThrow(RangeError);
    }
  });

  const anyLevel = fc.constantFrom<HudLevel>('ok', 'warn', 'low');
  const anyInput = fc.record({
    dtS: fc.constantFrom(0, 0.016, 0.1, 1),
    speedKmh: fc.constantFrom(0, 0.5, 3, 5, 60),
    gas: fc.boolean(),
    levels: fc.record({
      fuelL: anyLevel,
      stamina: anyLevel,
      satiety: anyLevel,
      hydration: anyLevel,
    }),
  });

  it('never hides something low, whatever the ride looks like, and never touches its input', () => {
    fc.assert(
      fc.property(fc.array(anyInput, { maxLength: 60 }), (inputs) => {
        let state = createHudShow();
        for (const input of inputs) {
          const before = JSON.stringify(state);
          const next = stepHudShow(state, input);
          expect(JSON.stringify(state)).toBe(before);
          const low = ALL.filter((resource) => input.levels[resource] === 'low');
          expect(next.shown).toEqual(ALL.filter((resource) => next.shown.includes(resource)));
          expect(next.shown).toEqual(expect.arrayContaining(low));
          if (next.atRest) expect(next.shown).toEqual(ALL);
          if (input.gas) expect(next.atRest).toBe(false);
          state = next;
        }
      }),
    );
  });

  it('comes to the same screen at any frame rate', () => {
    const ride: [Partial<HudShowInput>, number][] = [
      [{}, 4],
      [{ levels: { ...fine, stamina: 'warn' } }, 4],
      [{ levels: { ...fine, stamina: 'warn', fuelL: 'low' } }, 4],
      [standing, 2],
      [{ levels: { ...fine, satiety: 'warn' } }, 2],
    ];
    const at = (dtS: number) => {
      let state = createHudShow();
      return ride.map(([input, seconds]) => {
        state = run(state, { ...input, dtS }, seconds);
        return [state.atRest, state.shown];
      });
    };
    expect(at(1)).toEqual(at(0.02));
    expect(at(0.5)).toEqual(at(0.02));
  });
});
