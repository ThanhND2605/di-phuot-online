import { describe, expect, it } from 'vitest';
import { eventDefs, eventRatePerKm } from './events.ts';

describe('initial event content', () => {
  it('contains the ten contracted event IDs with free exits and all fault types', () => {
    // T21 thêm sự kiện theo mùa (có trường seasons); mười sự kiện gốc vẫn phải giữ nguyên.
    const yearRound = eventDefs.filter((event) => !('seasons' in event));
    expect(yearRound.map(({ id }) => id).sort()).toEqual([
      'brake-fade',
      'broken-chain',
      'corn-seller',
      'flat-tyre',
      'fog-ma-pi-leng',
      'lost-way',
      'overheat',
      'photo-kids',
      'rain-start',
      'tea-invite',
    ]);
    expect(
      new Set(
        eventDefs
          .filter((event) => event.trigger.kind === 'fault')
          .map((event) => (event.trigger.kind === 'fault' ? event.trigger.fault : null)),
      ),
    ).toEqual(new Set(['flatTyre', 'brokenChain', 'brakeFade', 'overheat']));
    for (const event of eventDefs) {
      expect(
        event.choices.some(
          (choice) =>
            !choice.requires?.length &&
            !choice.effects.some((effect) => effect.type === 'money' && effect.delta < 0),
        ),
      ).toBe(true);
    }
  });

  it('sets event rates by difficulty', () => {
    expect(eventRatePerKm).toEqual({ relaxed: 1 / 30, phuot: 1 / 18, real: 1 / 12 });
    expect(eventRatePerKm.relaxed).toBeLessThan(eventRatePerKm.phuot);
    expect(eventRatePerKm.phuot).toBeLessThan(eventRatePerKm.real);
  });
});
