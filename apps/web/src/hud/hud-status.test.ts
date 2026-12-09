import { describe, expect, it } from 'vitest';
import { INJURY_MAX_STAMINA, nextRandom, SIM_CONSTANTS } from '@phuot/shared';
import { hudAlertKey, resourceBarModel, resourceGaugeLevel } from './hud-status';
import type { HudResource } from './hud-status';

const resources: readonly HudResource[] = ['fuelL', 'stamina', 'satiety', 'hydration'];

describe('T26 resource bars', () => {
  it('shows injured stamina 60 on the scale of 100 with a cap at 70', () => {
    expect(resourceBarModel('stamina', 60, 'injured')).toEqual({
      fillPercent: 60,
      capPercent: 70,
      max: 100,
      danger: false,
    });
  });

  it('warns at severe stamina 25 with a cap at 40', () => {
    expect(resourceBarModel('stamina', 25, 'severe')).toEqual({
      fillPercent: 25,
      capPercent: 40,
      max: 100,
      danger: true,
    });
  });

  it.each([
    [30, false],
    [29.9, true],
    [100, false],
  ] as const)('healthy stamina %s has danger=%s and no cap marker', (value, danger) => {
    expect(resourceBarModel('stamina', value, 'none')).toEqual({
      fillPercent: value,
      capPercent: null,
      max: 100,
      danger,
    });
  });

  it('shows half a fuel tank as 50 percent without an injury cap', () => {
    expect(resourceBarModel('fuelL', SIM_CONSTANTS.tankL / 2, 'severe')).toEqual({
      fillPercent: 50,
      max: SIM_CONSTANTS.tankL,
      capPercent: null,
      danger: false,
    });
  });

  it.each([
    [0.149, true],
    [0.15, false],
  ] as const)('fuel fraction %s has danger=%s', (fraction, danger) => {
    expect(resourceBarModel('fuelL', SIM_CONSTANTS.tankL * fraction, 'none').danger).toBe(danger);
  });

  it.each(['satiety', 'hydration'] as const)(
    '%s never uses injury caps or low warnings',
    (resource) => {
      for (const value of [42, 5]) {
        expect(resourceBarModel(resource, value, 'severe')).toEqual({
          fillPercent: value,
          max: 100,
          capPercent: null,
          danger: false,
        });
      }
    },
  );

  it.each(resources)('%s undefined is empty without a danger warning', (resource) => {
    expect(resourceBarModel(resource, undefined, 'severe')).toMatchObject({
      fillPercent: 0,
      danger: false,
    });
  });

  it.each(resources)('%s clamps its fill to [0,100]', (resource) => {
    expect(resourceBarModel(resource, -5, 'none').fillPercent).toBe(0);
    expect(resourceBarModel(resource, 150, 'none').fillPercent).toBe(100);
  });

  it('keeps the stamina fill equal to its displayed value for every injury (seeded property)', () => {
    let seed = 26;
    for (const injury of ['none', 'injured', 'severe'] as const) {
      for (let i = 0; i < 250; i += 1) {
        const draw = nextRandom(seed);
        seed = draw.seed;
        const stamina = draw.value * INJURY_MAX_STAMINA[injury];
        const model = resourceBarModel('stamina', stamina, injury);
        expect(model.fillPercent).toBe(stamina);
        expect(model.fillPercent).toBeLessThanOrEqual(model.capPercent ?? 100);
      }
    }
  });
});

describe('T26 alerts derived from current sim state', () => {
  it('prioritizes no fuel over exhaustion and faults', () => {
    expect(hudAlertKey({ fuelL: 0, stamina: 0, faults: ['flatTyre'] })).toBe('hud.outOfFuel');
  });
  it('prioritizes exhaustion over faults when fuel remains', () => {
    expect(hudAlertKey({ fuelL: 1, stamina: 0, faults: ['flatTyre'] })).toBe('hud.exhausted');
  });
  it('reports an existing bike fault', () => {
    expect(hudAlertKey({ fuelL: 1, stamina: 50, faults: ['flatTyre'] })).toBe('hud.breakdown');
  });
  it('clears the alert when resources remain and no faults remain', () => {
    expect(hudAlertKey({ fuelL: 1, stamina: 50, faults: [] })).toBeUndefined();
  });
});

describe('T28 resource gauge levels', () => {
  it.each([
    [49.99, 'warn'],
    [50, 'ok'],
    [24.99, 'low'],
    [25, 'warn'],
  ] as const)('classifies percent boundary %s', (value, level) => {
    for (const resource of resources) {
      const raw = resource === 'fuelL' ? (value * SIM_CONSTANTS.tankL) / 100 : value;
      expect(resourceGaugeLevel(resource, raw, 'none')).toBe(
        resource === 'stamina' && value < 30 ? 'low' : level,
      );
    }
  });
  it('preserves danger thresholds and treats missing telemetry as neutral', () => {
    expect(resourceGaugeLevel('fuelL', SIM_CONSTANTS.tankL * 0.15, 'none')).toBe('low');
    expect(resourceGaugeLevel('stamina', 29.9, 'injured')).toBe('low');
    expect(resourceGaugeLevel('stamina', 30, 'injured')).toBe('warn');
    for (const resource of resources) {
      expect(resourceGaugeLevel(resource, undefined, 'severe')).toBe('ok');
    }
  });
  it('is injury independent and monotonic (seeded property)', () => {
    let seed = 28;
    const rank = { low: 0, warn: 1, ok: 2 };
    for (const resource of resources) {
      for (let i = 0; i < 250; i += 1) {
        const draw = nextRandom(seed);
        seed = draw.seed;
        const max = resource === 'fuelL' ? SIM_CONSTANTS.tankL : 100;
        const value = (draw.value * 1.4 - 0.2) * max;
        const level = resourceGaugeLevel(resource, value, 'none');
        expect(resourceGaugeLevel(resource, value, 'severe')).toBe(level);
        expect(rank[resourceGaugeLevel(resource, value + max / 10, 'none')]).toBeGreaterThanOrEqual(
          rank[level],
        );
        if (resourceBarModel(resource, value, 'none').danger) expect(level).toBe('low');
      }
    }
  });
});
