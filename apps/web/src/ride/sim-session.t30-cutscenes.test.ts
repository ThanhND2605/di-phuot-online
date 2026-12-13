import { afterEach, expect, it } from 'vitest';
import { defaultMotorbike, difficulties, economy, haGiangPois, haGiangRoute } from '@phuot/content';
import { parseCutscene, SIM_CONSTANTS, type Poi } from '@phuot/shared';
import { SimSession } from './sim-session';
import { useGameStore } from '../state/game-store';

const mealCutscenes: Readonly<Record<string, string>> = {
  'com-pho': 'an-com-pho',
  'thang-co': 'an-thang-co',
  'chao-au-tau': 'an-chao-au-tau',
  tra: 'uong-tra',
};

type Action = 'meal' | 'fuel' | 'rest';

function scene(id: string, groupActivity?: string) {
  return parseCutscene({
    id,
    ...(groupActivity === undefined ? {} : { groupActivity }),
    shots: [
      {
        durationS: 4,
        camera: {
          keyframes: [
            {
              atS: 0,
              position: { right: 0, up: 2, forward: 3 },
              lookAt: { right: 0, up: 0, forward: 0 },
            },
          ],
        },
        actors: [],
        subtitles: [],
      },
    ],
  });
}

function setup(
  action: Action,
  options: {
    scenes?: boolean;
    mapping?: Readonly<Record<string, string>>;
    activity?: boolean;
  } = {},
) {
  const stop = haGiangRoute.stops.find((entry) => entry.id === 'ma-pi-leng');
  if (!stop) throw new Error('Missing scenic route stop ma-pi-leng');
  const poi: Poi = {
    id: 't30-stop',
    osmId: 'manual/t30-stop',
    kind: action === 'fuel' ? 'fuel' : 'food',
    name: 'T30 stop',
    lat: 0,
    lon: 0,
    distM: stop.distM,
    offsetM: 0,
  };
  // Spread keeps this test type-safe before SimSession accepts the optional mapping.
  const mapping = { mealCutscenes: options.mapping ?? mealCutscenes };
  const ids =
    action === 'meal'
      ? [...Object.values(mealCutscenes), 'ngo-nuong']
      : [action === 'fuel' ? 'do-xang' : 'nghi-chan'];
  const cutscenes =
    options.scenes === false
      ? []
      : ids.map((id) =>
          scene(id, options.activity ? (action === 'fuel' ? 'refueling' : 'resting') : undefined),
        );
  const session = new SimSession(
    defaultMotorbike,
    difficulties,
    new URLSearchParams('seed=1&weather=clear&hour=10'),
    { distM: stop.distM, lateralM: 0, speedMps: 0, leanRad: 0 },
    { economy, haGiangPois: { ...haGiangPois, pois: [poi] }, cutscenes, ...mapping },
    haGiangRoute,
    { write: () => true },
    () => 1_800_000_000_000,
  );
  session.state.moneyVnd = 2_000_000;
  session.state.fuelL = 1;
  session.state.stamina = 40;
  session.state.satiety = 30;
  session.state.hydration = 30;
  session.state.faults = ['flatTyre'];
  return { session, target: action === 'rest' ? stop : poi, poi };
}

function expectScene(session: SimSession, id: string) {
  const active = session.cutscene;
  if (!active) throw new Error(`Missing action cutscene: ${id}`);
  expect(active.definition.id).toBe(id);
  expect(active.definition.id).not.toBe('ngo-nuong');
}

function snapshot(session: SimSession) {
  return structuredClone({ state: session.state, inventory: session.inventory });
}

afterEach(() => useGameStore.setState(null, true));

it.each(Object.entries(mealCutscenes))(
  'buying %s queues %s after the menu closes',
  (id, expected) => {
    const { session, target } = setup('meal');
    session.openMenu(target);
    expect(session.buyMeal(id)).toBe('success');
    expect(session.cutscene).toBeUndefined();
    session.closeMenu();
    expectScene(session, expected);
  },
);

it('buys an unmapped meal without falling back to corn grilling', () => {
  const { session, target } = setup('meal', { mapping: { tra: 'uong-tra' } });
  session.openMenu(target);
  expect(session.buyMeal('com-pho')).toBe('success');
  session.closeMenu();
  expect(session.cutscene).toBeUndefined();
});

it('does not queue a meal when funds are insufficient', () => {
  const { session, target } = setup('meal');
  session.state.moneyVnd = 0;
  session.openMenu(target);
  const before = snapshot(session);
  expect(session.buyMeal('com-pho')).toBe('insufficientFunds');
  session.closeMenu();
  expect(session.cutscene).toBeUndefined();
  expect(snapshot(session)).toEqual(before);
});

it.each([SIM_CONSTANTS.tankL, 1])('queues refueling after buying %s liters', (liters) => {
  const { session, target } = setup('fuel');
  session.openMenu(target);
  expect(session.refuel(liters)).toBe('success');
  expect(session.cutscene).toBeUndefined();
  session.closeMenu();
  expectScene(session, 'do-xang');
});

it('plays refueling again on the next one-liter purchase after skipping', () => {
  const { session, target } = setup('fuel');
  for (let purchase = 0; purchase < 2; purchase++) {
    session.openMenu(target);
    expect(session.refuel(1)).toBe('success');
    session.closeMenu();
    expectScene(session, 'do-xang');
    session.endCutscene();
    expect(session.cutscene).toBeUndefined();
  }
  expect(session.state.fuelL).toBe(3);
});

it.each(['money', 'full', 'wrong-poi'] as const)(
  'does not queue rejected refueling: %s',
  (reason) => {
    const { session, target } = setup(reason === 'wrong-poi' ? 'meal' : 'fuel');
    if (reason === 'money') session.state.moneyVnd = 0;
    if (reason === 'full') session.state.fuelL = SIM_CONSTANTS.tankL;
    session.openMenu(target);
    const before = snapshot(session);
    expect(session.refuel(1)).toBe(
      reason === 'money' ? 'insufficientFunds' : reason === 'full' ? 'tankFull' : 'unavailable',
    );
    session.closeMenu();
    expect(session.cutscene).toBeUndefined();
    expect(snapshot(session)).toEqual(before);
  },
);

it('queues resting at a scenic route stop', () => {
  const { session, target } = setup('rest');
  session.openMenu(target);
  expect(session.rest()).toBe('success');
  expect(session.cutscene).toBeUndefined();
  session.closeMenu();
  expectScene(session, 'nghi-chan');
});

it('rejects resting at an OSM POI without a cutscene', () => {
  const { session, poi } = setup('rest');
  session.openMenu(poi);
  const before = snapshot(session);
  expect(session.rest()).toBe('unavailable');
  session.closeMenu();
  expect(session.cutscene).toBeUndefined();
  expect(snapshot(session)).toEqual(before);
});

it.each(['fuel', 'meal', 'rest'] as const)(
  '%s presentation preserves the entire action result',
  (action) => {
    const shown = setup(action);
    const empty = setup(action, { scenes: false });
    expect(snapshot(shown.session)).toEqual(snapshot(empty.session));
    for (const { session, target } of [shown, empty]) {
      session.openMenu(target);
      expect(
        action === 'fuel'
          ? session.refuel(SIM_CONSTANTS.tankL)
          : action === 'meal'
            ? session.buyMeal('com-pho')
            : session.rest(),
      ).toBe('success');
      session.closeMenu();
    }
    const result = snapshot(empty.session);
    expect(snapshot(shown.session)).toEqual(result);
    expect(empty.session.cutscene).toBeUndefined();
    expectScene(
      shown.session,
      action === 'fuel' ? 'do-xang' : action === 'meal' ? 'an-com-pho' : 'nghi-chan',
    );
    shown.session.endCutscene();
    expect(snapshot(shown.session)).toEqual(result);
    expect(shown.session.cutscene).toBeUndefined();
  },
);

it.each(['fuel', 'rest'] as const)(
  'broadcasts %s activity during its cutscene and restores riding',
  (action) => {
    const { session, target } = setup(action, { activity: true });
    const before = session.groupActivity;
    expect(before).toEqual({ activity: 'riding' });
    session.openMenu(target);
    expect(action === 'fuel' ? session.refuel(1) : session.rest()).toBe('success');
    session.closeMenu();
    expectScene(session, action === 'fuel' ? 'do-xang' : 'nghi-chan');
    expect(session.groupActivity).toEqual({
      activity: action === 'fuel' ? 'refueling' : 'resting',
    });
    session.endCutscene();
    expect(session.groupActivity).toEqual(before);
  },
);
