import { describe, expect, it } from 'vitest';
import { useItem } from '../prep/logic.ts';
import { stayOvernight } from '../poi/logic.ts';
import { parseSave, serializeSave, SimStateSchema } from '../save/schema.ts';
import type { SaveGame } from '../save/schema.ts';
import { applyBody, eat, rideLimits } from './body.ts';
import { healOvernight, INJURY_MAX_SPEED_KMH, INJURY_MAX_STAMINA, treatInjury } from './crash.ts';
import { createInitialState } from './step.ts';
import { TIME_SCALE } from './types.ts';
import type { DifficultyParams, SimInput, SimState } from './types.ts';

const phuot: DifficultyParams = {
  id: 'phuot',
  fuelMul: 1,
  staminaMul: 1,
  hungerMul: 1,
  wearMul: 1,
  failureMul: 1,
  fuelCanRunOut: true,
  failuresEnabled: true,
  fastTravel: true,
  startMoneyVnd: 2_000_000,
};
function initial(patch: Partial<SimState> = {}): SimState {
  return { ...createInitialState(phuot, 42, 1), ...patch };
}
function saveWithSim(sim: SimState): SaveGame {
  return {
    version: 1,
    savedAt: 1_800_000_000_000,
    tripId: 'trip-42',
    seed: 42,
    difficultyId: 'phuot',
    bikeId: 'wave-alpha',
    realWeather: false,
    sim,
    ride: { distM: 0, lateralM: 0 },
    inventory: {},
    eventState: { rngSeed: 42, lastEventM: 0, counts: {}, fogSeen: false },
    pendingEventIds: [],
    stats: { startClockMin: 420, breakdowns: 0, playS: 0, finished: false },
  };
}

describe('T22E-3 injury acceptance', () => {
  it.each([
    ['none', 'none'],
    ['injured', 'none'],
    ['severe', 'injured'],
  ] as const)(
    '10. treatInjury and healOvernight heal %s → %s exactly one level',
    (level, healed) => {
      expect(treatInjury(level)).toBe(healed);
      expect(healOvernight(level)).toBe(healed);
    },
  );
  it('10. exports the exact stamina and speed caps for all injury levels', () => {
    expect(INJURY_MAX_STAMINA).toEqual({ none: 100, injured: 70, severe: 40 });
    expect(INJURY_MAX_SPEED_KMH).toEqual({ none: Infinity, injured: 45, severe: 25 });
  });
  it.each([
    ['none', Infinity],
    ['injured', 45],
    ['severe', 25],
  ] as const)(
    '11. rideLimits caps healthy fully fuelled bike with injury %s at %s',
    (injury, cap) => {
      expect(rideLimits(initial({ injury })).maxSpeedKmh).toBe(cap);
    },
  );
  it('11. flatTyre with injured keeps the lower existing speed limit 10', () => {
    expect(rideLimits(initial({ injury: 'injured', faults: ['flatTyre'] })).maxSpeedKmh).toBe(10);
  });
  it('12. applyBody resting ten game hours with severe injury recovers 30 to exactly 40', () => {
    const input: SimInput = {
      realDtS: (10 * 3600) / TIME_SCALE,
      distanceM: 0,
      speedKmh: 0,
      grade: 0,
      brake: 0,
      roadRoughness: 0,
      raining: false,
      hasRaincoat: false,
      activity: 'resting',
      loadKg: 0,
    };
    const result = applyBody(initial({ injury: 'severe', stamina: 30 }), input, phuot);
    expect(result.state.stamina).toBe(40);
    expect(result.state.injury).toBe('severe');
  });
  it('12. eat with +50 stamina clamps injured stamina 60 to exactly 70', () => {
    const result = eat(initial({ injury: 'injured', stamina: 60 }), {
      stamina: 50,
      satiety: 0,
      hydration: 0,
      specialty: false,
    });
    expect(result.stamina).toBe(70);
    expect(result.injury).toBe('injured');
  });
  it.each([
    ['injured', 50, 'none', 65],
    ['severe', 38, 'injured', 53],
  ] as const)(
    '13. first-aid heals %s at stamina %s to %s at %s and consumes one item',
    (injury, stamina, healed, expectedStamina) => {
      const state = initial({ injury, stamina });
      expect(useItem(state, { 'first-aid': 2 }, 'first-aid')).toEqual({
        ok: true,
        state: { ...state, injury: healed, stamina: expectedStamina },
        inventory: { 'first-aid': 1 },
      });
    },
  );
  it('13. first-aid without injury retains legacy behavior for both none and absent injury and consumes one', () => {
    const state = initial({ stamina: 50 });
    const legacy = useItem(state, { 'first-aid': 1 }, 'first-aid');
    expect(legacy).toEqual({ ok: true, state: { ...state, stamina: 65 }, inventory: {} });
    const explicit = useItem({ ...state, injury: 'none' }, { 'first-aid': 1 }, 'first-aid');
    expect(explicit.ok).toBe(true);
    if (!explicit.ok || !legacy.ok) throw new Error('first-aid must succeed');
    const { injury, ...explicitState } = explicit.state;
    expect(injury ?? 'none').toBe('none');
    expect(explicitState).toEqual(legacy.state);
    expect(explicit.inventory).toEqual(legacy.inventory);
  });
  it.each([
    ['injured', 'none'],
    ['severe', 'injured'],
  ] as const)(
    '14. stayOvernight heals %s → %s once after sleeping, preserving normal money and clock',
    (injury, healed) => {
      const state = initial({ clockMin: 22 * 60, stamina: 30 });
      const baseline = stayOvernight(state, 150_000, phuot);
      const result = stayOvernight({ ...state, injury }, 150_000, phuot);
      expect(baseline.ok).toBe(true);
      expect(result.ok).toBe(true);
      if (!result.ok || !baseline.ok) throw new Error('stayOvernight must succeed');
      expect(result.state.injury).toBe(healed);
      expect(result.state.moneyVnd).toBe(baseline.state.moneyVnd);
      expect(result.state.moneyVnd).toBe(state.moneyVnd - 150_000);
      expect(result.state.clockMin).toBe(baseline.state.clockMin);
      expect(result.state.clockMin).toBe(30 * 60);
      // Sleeping uses the old injury cap; healing afterwards must not refill stamina again.
      expect(result.state.stamina).toBe(injury === 'severe' ? 40 : 70);
    },
  );
  it('15. SimStateSchema and old saves accept absent injury, interpreted as none', () => {
    const state = initial();
    const parsed: SimState = SimStateSchema.parse(state);
    expect(parsed.injury ?? 'none').toBe('none');
    expect(parsed).toEqual(state);
    const save = saveWithSim(state);
    const result = parseSave(serializeSave(save));
    expect(result).toEqual({ ok: true, save });
    if (!result.ok) throw new Error('legacy save must parse');
    const restored: SimState = result.save.sim;
    expect(restored.injury ?? 'none').toBe('none');
  });
  it('15. severe injury survives serializeSave/parseSave round-trip', () => {
    // SimState is structurally assignable to the old schema's inferred type, so this
    // fixture typechecks before task B adds injury to that strict runtime schema.
    const save = saveWithSim(initial({ injury: 'severe', stamina: 40 }));
    const result = parseSave(serializeSave(save));
    expect(result).toEqual({ ok: true, save });
    if (!result.ok) throw new Error('severe injury save must parse');
    const restored: SimState = result.save.sim;
    expect(restored.injury).toBe('severe');
  });
  it('15. broken is rejected specifically as an invalid save and an invalid injury enum', () => {
    const sim = { ...initial(), injury: 'broken' };
    const result = SimStateSchema.safeParse(sim);
    expect(result.success).toBe(false);
    if (result.success) throw new Error('broken injury must be rejected');
    expect(result.error.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'invalid_value', path: ['injury'] }),
      ]),
    );
    expect(parseSave(JSON.stringify({ ...saveWithSim(initial()), sim }))).toEqual({
      ok: false,
      reason: 'invalid',
    });
  });
});
