import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { addItem, removeItem } from '../prep/logic.ts';
import type { Inventory, ItemDef, PackLimits } from '../prep/types.ts';
import { repairWithKit } from '../sim/bike.ts';
import { eat } from '../sim/body.ts';
import { stepSim } from '../sim/step.ts';
import { SIM_CONSTANTS, TIME_SCALE } from '../sim/types.ts';
import type { DifficultyParams, FaultId, PartId, SimInput, SimState } from '../sim/types.ts';
import { applyChoice, availableChoices } from './apply.ts';
import type { Choice, Effect, EventDef } from './schema.ts';

const difficulty: DifficultyParams = Object.freeze({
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
});
const catalog: readonly ItemDef[] = Object.freeze([
  Object.freeze({
    id: 'water',
    priceVnd: 10_000,
    volumeL: 1,
    weightKg: 1,
    maxCount: 5,
    consumable: true,
  }),
  Object.freeze({
    id: 'patch-kit',
    priceVnd: 30_000,
    volumeL: 0.5,
    weightKg: 0.2,
    maxCount: 3,
    consumable: true,
  }),
  Object.freeze({
    id: 'camera',
    priceVnd: 100_000,
    volumeL: 2,
    weightKg: 1,
    maxCount: 1,
    consumable: false,
  }),
]);
const limits: PackLimits = Object.freeze({ volumeL: 10, weightKg: 10 });

function initial(overrides: Partial<SimState> = {}): SimState {
  const state: SimState = {
    clockMin: 420,
    startWeekday: 3,
    fuelL: 2,
    stamina: 40,
    satiety: 80,
    hydration: 80,
    bike: { tyre: 20, brake: 60, chain: 30, oil: 70 },
    faults: [],
    moneyVnd: 100_000,
    rngSeed: 123,
    odometerM: 12_345,
    ...overrides,
  };
  Object.freeze(state.bike);
  Object.freeze(state.faults);
  return Object.freeze(state);
}
function choice(effects: Effect[], requires?: Choice['requires']): Choice {
  effects.forEach((effect) => Object.freeze(effect));
  Object.freeze(effects);
  if (requires !== undefined) Object.freeze(requires);
  return Object.freeze({ id: 'act', effects, ...(requires === undefined ? {} : { requires }) });
}
function run(state: SimState, inv: Inventory, selected: Choice, packLimits = limits) {
  Object.freeze(inv);
  const result = applyChoice(state, inv, selected, difficulty, catalog, packLimits);
  if (!result.ok) throw new Error(`Expected successful choice: ${result.reason}`);
  return result;
}
function definition(selected: Choice): EventDef {
  const choices = [selected, choice([])];
  Object.freeze(choices);
  return Object.freeze({
    id: 'test',
    trigger: Object.freeze({ kind: 'random' }),
    weight: 1,
    maxPerTrip: 1,
    choices,
  });
}
function waitInput(minutes: number, activity: 'resting' | 'idle'): SimInput {
  return {
    // game minutes = realDtS * TIME_SCALE / 60, hence realDtS = minutes*60/TIME_SCALE.
    realDtS: (minutes * 60) / TIME_SCALE,
    activity,
    distanceM: 0,
    speedKmh: 0,
    grade: 0,
    brake: 0,
    roadRoughness: 0,
    raining: false,
    hasRaincoat: false,
    loadKg: 0,
  };
}

describe('availableChoices', () => {
  it.each([{}, { camera: 0 }])('locks missingItem and names the required camera for %j', (inv) => {
    const selected = choice([], ['camera']);
    const state = initial();
    const result = availableChoices(definition(selected), state, Object.freeze(inv));
    const first = result[0];
    if (first === undefined) throw new Error('Expected required choice');
    expect(first).toEqual({ ...selected, locked: { reason: 'missingItem', item: 'camera' } });
    expect(state).toEqual(initial());
  });
  it('checks every required item rather than only the first', () => {
    const selected = choice([], ['camera', 'patch-kit']);
    const result = availableChoices(definition(selected), initial(), Object.freeze({ camera: 1 }));
    const first = result[0];
    if (first === undefined) throw new Error('Expected choice');
    expect(first.locked).toEqual({ reason: 'missingItem', item: 'patch-kit' });
  });
  it('locks insufficientFunds for cumulative negative money effects', () => {
    // 60,000 + 50,000 = 110,000 > wallet 100,000; neither debit alone exceeds it.
    const selected = choice([
      { type: 'money', delta: -60_000 },
      { type: 'money', delta: -50_000 },
    ]);
    const result = availableChoices(definition(selected), initial(), Object.freeze({}));
    const first = result[0];
    if (first === undefined) throw new Error('Expected paid choice');
    expect(first.locked).toEqual({ reason: 'insufficientFunds' });
  });
  it('does not offset required upfront funds with positive money effects', () => {
    // Total debits 120,000 > 100,000 even with a +100,000 reward.
    const selected = choice([
      { type: 'money', delta: 100_000 },
      { type: 'money', delta: -60_000 },
      { type: 'money', delta: -60_000 },
    ]);
    const result = availableChoices(definition(selected), initial(), {});
    const first = result[0];
    if (first === undefined) throw new Error('Expected paid choice');
    expect(first.locked).toEqual({ reason: 'insufficientFunds' });
  });
  it('keeps order and effects, unlocking sufficient items/funds and the free exit', () => {
    const selected = choice(
      [
        { type: 'money', delta: -60_000 },
        { type: 'money', delta: -40_000 },
      ],
      ['camera'],
    );
    const def = definition(selected);
    const inv = Object.freeze({ camera: 1 });
    const result = availableChoices(def, initial(), inv);
    expect(result).toHaveLength(2);
    expect(result.map(({ id, effects }) => ({ id, effects }))).toEqual(
      def.choices.map(({ id, effects }) => ({ id, effects })),
    );
    for (const entry of result) expect(entry.locked).toBeUndefined();
    expect(inv).toEqual({ camera: 1 });
  });
});

describe('applyChoice', () => {
  it.each([
    { delta: 25_000, moneyVnd: 125_000 },
    { delta: -20_000, moneyVnd: 80_000 },
    { delta: -100_000, moneyVnd: 0 },
  ])('applies money $delta', ({ delta, moneyVnd }) => {
    const state = initial();
    const result = run(state, {}, choice([{ type: 'money', delta }]));
    expect(result).toEqual({ ok: true, state: { ...state, moneyVnd }, inventory: {} });
    expect(state.moneyVnd).toBe(100_000);
  });

  it.each(['stamina', 'satiety', 'hydration'] as const)(
    'adds and clamps %s at both ends',
    (type) => {
      const state = initial({ [type]: 40 });
      // 40+25=65; 40+90 caps at 100; 40-90 floors at zero.
      for (const [delta, expected] of [
        [25, 65],
        [90, 100],
        [-90, 0],
      ] as const) {
        expect(run(state, {}, choice([{ type, delta }])).state).toEqual({
          ...state,
          [type]: expected,
        });
      }
      const food = { stamina: 0, satiety: 0, hydration: 0, specialty: false, [type]: 25 };
      expect(run(state, {}, choice([{ type, delta: 25 }])).state).toEqual(eat(state, food));
      expect(state[type]).toBe(40);
    },
  );

  it.each([
    { delta: 1, expected: 3 },
    { delta: 10, expected: SIM_CONSTANTS.tankL },
    { delta: -10, expected: 0 },
  ])('adds fuel $delta with [0,tankL] clamps', ({ delta, expected }) => {
    // Starting at 2 L: +1=3, +10 caps at tankL=4, -10 floors at zero.
    const state = initial();
    expect(run(state, {}, choice([{ type: 'fuel', delta }])).state).toEqual({
      ...state,
      fuelL: expected,
    });
  });

  it.each([
    { activity: 'resting' as const, stamina: 55 },
    { activity: 'idle' as const, stamina: 39 },
  ])('waits 60 game minutes $activity via stationary simulation', ({ activity, stamina }) => {
    const state = initial();
    const result = run(state, { water: 1 }, choice([{ type: 'wait', minutes: 60, activity }]));
    // One game hour: resting +15 or idle -1 stamina; no -8; water -12.
    // 420+60=480; 40+15=55 / 40-1=39; 80-8=72; 80-12=68.
    expect(result.state).toEqual({ ...state, clockMin: 480, stamina, satiety: 72, hydration: 68 });
    expect(result.state).toEqual(stepSim(state, waitInput(60, activity), difficulty).state);
    expect(result.inventory).toEqual({ water: 1 });
    expect(state).toEqual(initial());
  });
  it('passes difficulty hunger and stamina multipliers to idle simulation', () => {
    const state = initial();
    const harder = Object.freeze({ ...difficulty, staminaMul: 1.3, hungerMul: 1.2 });
    const result = applyChoice(
      state,
      {},
      choice([{ type: 'wait', minutes: 60, activity: 'idle' }]),
      harder,
      catalog,
      limits,
    );
    if (!result.ok) throw new Error(`Unexpected wait failure: ${result.reason}`);
    // Idle -1*1.3=-1.3; nutrition -8*1.2=-9.6 and -12*1.2=-14.4.
    expect(result.state.clockMin).toBe(480);
    expect(result.state.stamina).toBeCloseTo(38.7, 10);
    expect(result.state.satiety).toBeCloseTo(70.4, 10);
    expect(result.state.hydration).toBeCloseTo(65.6, 10);
    expect(result.state).toEqual(stepSim(state, waitInput(60, 'idle'), harder).state);
  });

  it.each([1, 2])(
    'consumes exactly one of %s items without applying its normal use effect',
    (count) => {
      const state = initial();
      const inv = Object.freeze({ water: count, camera: 1 });
      const result = run(state, inv, choice([{ type: 'consumeItem', item: 'water' }]));
      const expected = count === 1 ? { camera: 1 } : { water: 1, camera: 1 };
      expect(result).toEqual({ ok: true, state, inventory: expected });
      expect(result.inventory).toEqual(removeItem(inv, 'water'));
      expect(inv).toEqual({ water: count, camera: 1 });
    },
  );
  it('gains exactly one item without charging its catalog price', () => {
    const state = initial();
    const inv = Object.freeze({ water: 1 });
    const result = run(state, inv, choice([{ type: 'gainItem', item: 'water' }]));
    expect(result).toEqual({ ok: true, state, inventory: { water: 2 } });
    const added = addItem(inv, 'water', catalog, limits);
    if (!added.ok) throw new Error(`Invalid fixture: ${added.reason}`);
    expect(result.inventory).toEqual(added.inventory);
    expect(inv).toEqual({ water: 1 });
  });
  it.each([
    { packLimits: { volumeL: 1, weightKg: 10 }, inv: { water: 1 }, reason: 'overVolume' },
    { packLimits: { volumeL: 10, weightKg: 1 }, inv: { water: 1 }, reason: 'overWeight' },
    { packLimits: limits, inv: { water: 5 }, reason: 'maxCount' },
  ])(
    'ignores a gain rejected by $reason and continues later effects',
    ({ packLimits, inv, reason }) => {
      // One water is 1 L / 1 kg; another would exceed a 1 L or 1 kg limit, or count 5.
      const state = initial();
      const result = run(
        state,
        inv,
        choice([
          { type: 'gainItem', item: 'water' },
          { type: 'money', delta: 1 },
        ]),
        Object.freeze(packLimits),
      );
      expect(result).toEqual({ ok: true, state: { ...state, moneyVnd: 100_001 }, inventory: inv });
      expect(addItem(inv, 'water', catalog, packLimits)).toEqual({ ok: false, reason });
    },
  );

  it.each<{ fault: FaultId; part: PartId; condition: number; expected: number }>([
    { fault: 'flatTyre', part: 'tyre', condition: 20, expected: 50 },
    { fault: 'brakeFade', part: 'brake', condition: 60, expected: 60 },
    { fault: 'brokenChain', part: 'chain', condition: 30, expected: 50 },
    { fault: 'overheat', part: 'oil', condition: 70, expected: 70 },
  ])(
    'repairs $fault without lowering an already healthy part',
    ({ fault, part, condition, expected }) => {
      // Repaired part = max(condition,50); unrelated fault and parts must survive.
      const other: FaultId = fault === 'flatTyre' ? 'brokenChain' : 'flatTyre';
      const base = initial();
      const state = initial({ bike: { ...base.bike, [part]: condition }, faults: [fault, other] });
      const result = run(state, {}, choice([{ type: 'repair', fault }]));
      expect(result.state).toEqual({
        ...state,
        bike: { ...state.bike, [part]: expected },
        faults: [other],
      });
      const repaired = repairWithKit(state, fault);
      if (!repaired.ok) throw new Error(`Invalid repair fixture: ${repaired.reason}`);
      expect(result.state).toEqual(repaired.state);
      expect(state.faults).toEqual([fault, other]);
      expect(state.bike[part]).toBe(condition);
    },
  );

  it('applies meter effects in declaration order with intermediate clamps', () => {
    const state = initial();
    // 40+90 => cap100; 100-50=50. Reversing gives clamp(40-50)=0 then +90=90.
    const forward = run(
      state,
      {},
      choice([
        { type: 'stamina', delta: 90 },
        { type: 'stamina', delta: -50 },
      ]),
    );
    const reverse = run(
      state,
      {},
      choice([
        { type: 'stamina', delta: -50 },
        { type: 'stamina', delta: 90 },
      ]),
    );
    expect(forward.state.stamina).toBe(50);
    expect(reverse.state.stamina).toBe(90);
  });
  it('consumes before gaining so the freed capacity can be used', () => {
    const inv = Object.freeze({ water: 1 });
    const result = run(
      initial(),
      inv,
      choice([
        { type: 'consumeItem', item: 'water' },
        { type: 'gainItem', item: 'patch-kit' },
      ]),
      Object.freeze({ volumeL: 1, weightKg: 1 }),
    );
    // Remove 1 L water first, leaving room for the .5 L / .2 kg kit.
    expect(result.inventory).toEqual({ 'patch-kit': 1 });
    expect(inv).toEqual({ water: 1 });
  });
  it('applies wait before hydration gain', () => {
    const state = initial({ hydration: 95 });
    // 95-12=83 then +10=93; gain before waiting would cap100 then reach88.
    const result = run(
      state,
      {},
      choice([
        { type: 'wait', minutes: 60, activity: 'resting' },
        { type: 'hydration', delta: 10 },
      ]),
    );
    expect(result.state.hydration).toBe(93);
    expect(result.state.clockMin).toBe(480);
  });

  it.each([
    {
      selected: choice([{ type: 'stamina', delta: 10 }], ['camera']),
      inv: {},
      reason: 'missingItem',
    },
    {
      selected: choice([
        { type: 'money', delta: 1 },
        { type: 'consumeItem', item: 'water' },
      ]),
      inv: {},
      reason: 'missingItem',
    },
    {
      selected: choice([
        { type: 'consumeItem', item: 'water' },
        { type: 'consumeItem', item: 'water' },
      ]),
      inv: { water: 1 },
      reason: 'missingItem',
    },
    {
      selected: choice([
        { type: 'stamina', delta: 10 },
        { type: 'money', delta: -100_001 },
      ]),
      inv: { water: 1 },
      reason: 'insufficientFunds',
    },
    {
      selected: choice([
        { type: 'consumeItem', item: 'water' },
        { type: 'money', delta: -60_000 },
        { type: 'money', delta: -50_000 },
      ]),
      inv: { water: 1 },
      reason: 'insufficientFunds',
    },
  ])('rejects $reason atomically for $selected.effects', ({ selected, inv, reason }) => {
    const state = initial();
    const beforeInventory = { ...inv };
    Object.freeze(inv);
    expect(applyChoice(state, inv, selected, difficulty, catalog, limits)).toEqual({
      ok: false,
      reason,
    });
    expect(state).toEqual(initial());
    expect(inv).toEqual(beforeInventory);
  });

  it('keeps every resource bounded and leaves frozen inputs intact (property)', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 100 }),
        fc.integer({ min: -1000, max: 1000 }),
        (meter, delta) => {
          const state = initial({ stamina: meter, satiety: meter, hydration: meter, fuelL: 2 });
          const inv = Object.freeze({ camera: 1 });
          const result = run(
            state,
            inv,
            choice([
              { type: 'stamina', delta },
              { type: 'satiety', delta },
              { type: 'hydration', delta },
              { type: 'fuel', delta },
            ]),
          );
          for (const type of ['stamina', 'satiety', 'hydration'] as const) {
            expect(result.state[type]).toBe(Math.min(100, Math.max(0, meter + delta)));
            expect(state[type]).toBe(meter);
          }
          expect(result.state.fuelL).toBe(Math.min(SIM_CONSTANTS.tankL, Math.max(0, 2 + delta)));
          expect(state.fuelL).toBe(2);
          expect(inv).toEqual({ camera: 1 });
        },
      ),
      { seed: 20261111, numRuns: 100 },
    );
  });
});
