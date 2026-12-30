import { describe, expect, it } from 'vitest';
import { HUD_RESOURCES, SIM_CONSTANTS } from '@phuot/shared';
import type { HudResource } from '@phuot/shared';
import { gaugePills, hudLevels, percentLeft } from './hud-status';

const full = { fuelL: SIM_CONSTANTS.tankL, stamina: 100, satiety: 100, hydration: 100 };
const sim = (left: Partial<Record<HudResource, number>>) => ({
  ...full,
  ...left,
  injury: 'none' as const,
});

describe('how full the four are', () => {
  it('tells full, half and low apart', () => {
    expect(hudLevels(sim({}))).toEqual({
      fuelL: 'ok',
      stamina: 'ok',
      satiety: 'ok',
      hydration: 'ok',
    });
    expect(
      hudLevels(sim({ fuelL: SIM_CONSTANTS.tankL * 0.1, stamina: 29, satiety: 49, hydration: 24 })),
    ).toEqual({ fuelL: 'low', stamina: 'low', satiety: 'warn', hydration: 'low' });
  });

  it('says 0 percent only when nothing is left', () => {
    expect(percentLeft('fuelL', SIM_CONSTANTS.tankL * 0.14, 'none')).toBe(14);
    expect(percentLeft('fuelL', 0.001, 'none')).toBe(1);
    expect(percentLeft('fuelL', 0, 'none')).toBe(0);
    expect(percentLeft('stamina', undefined, 'none')).toBe(0);
    expect(percentLeft('satiety', 100, 'none')).toBe(100);
  });
});

describe('the pills on the road', () => {
  it('puts the low ones before those that only dropped a little', () => {
    const now = sim({ fuelL: SIM_CONSTANTS.tankL * 0.4, satiety: 20, hydration: 10 });
    expect(gaugePills(['fuelL', 'satiety', 'hydration'], now, 4)).toEqual([
      'satiety',
      'hydration',
      'fuelL',
    ]);
    expect(gaugePills(['fuelL', 'satiety', 'hydration'], now, 2)).toEqual(['satiety', 'hydration']);
  });

  it('shows only what the rules ask for, and never a full one', () => {
    expect(gaugePills([], sim({ satiety: 5 }), 4)).toEqual([]);
    expect(gaugePills(HUD_RESOURCES, sim({}), 4)).toEqual([]);
  });

  it('leaves an empty tank and an empty rider to their own message', () => {
    expect(gaugePills(HUD_RESOURCES, sim({ fuelL: 0, stamina: 0, satiety: 0 }), 4)).toEqual([
      'satiety',
    ]);
  });
});
