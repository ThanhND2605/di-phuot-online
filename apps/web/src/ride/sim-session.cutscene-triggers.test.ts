import { afterEach, expect, it, vi } from 'vitest';
import {
  defaultMotorbike,
  difficulties,
  economy,
  eventDefs,
  haGiangPois,
  haGiangRoute,
} from '@phuot/content';
import { cutsceneDurationS, parseCutscene } from '@phuot/shared';
import type { Poi } from '@phuot/shared';
import { SimSession } from './sim-session';
import { useGameStore } from '../state/game-store';

const sceneIds = [
  'an-com-pho',
  'sua-xe',
  'ngu-homestay',
  'ngu-homestay-cham-soc',
  'so-cuu',
  'keo-xe',
];

function setup(kind: Poi['kind'] = 'food', ids = sceneIds, weather = 'clear') {
  const fogStop = haGiangRoute.stops.find((stop) => stop.id === 'ma-pi-leng');
  if (!fogStop) throw new Error('Missing fog zone stop');
  const poi: Poi = {
    id: 'test-stop',
    osmId: 'manual/test-stop',
    kind,
    name: 'Test stop',
    lat: 0,
    lon: 0,
    distM: fogStop.distM,
    offsetM: 0,
  };
  const ride = { distM: poi.distM, lateralM: 0, speedMps: 0, leanRad: 0 };
  const mealMapping = { mealCutscenes: { 'com-pho': 'an-com-pho' } };
  const session = new SimSession(
    defaultMotorbike,
    difficulties,
    new URLSearchParams(`seed=1&weather=${weather}`),
    ride,
    {
      economy,
      ...mealMapping,
      haGiangPois: { ...haGiangPois, pois: [poi] },
      cutscenes: ids.map((id) =>
        parseCutscene({
          id,
          shots: [
            {
              durationS: 2,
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
        }),
      ),
    },
    haGiangRoute,
  );
  session.state.moneyVnd = 2_000_000;
  session.state.stamina = 40;
  return { session, poi, ride };
}

function mealId() {
  const meal = economy.meals[0];
  if (!meal) throw new Error('Missing meal');
  return meal.id;
}

function expectScene(session: SimSession, id: string) {
  const scene = session.cutscene;
  if (!scene) throw new Error(`Missing cutscene ${id}`);
  expect(scene.definition.id).toBe(id);
  expect(session.paused).toBe(true);
  return scene;
}

function snapshot(session: SimSession) {
  return structuredClone({ state: session.state, inventory: session.inventory });
}

afterEach(() => {
  useGameStore.setState(null, true);
  vi.restoreAllMocks();
});

it('queues a successful meal until closing, deduplicates it and plays again on a new visit', () => {
  const { session, poi } = setup();
  session.openMenu(poi);
  expect(session.buyMeal(mealId())).toBe('success');
  expect(session.buyMeal(mealId())).toBe('success');
  expect(session.cutscene).toBeUndefined();
  const beforeClose = snapshot(session);
  const save = vi.spyOn(session, 'saveNow');
  session.closeMenu();
  expect(save).toHaveBeenCalledTimes(1);
  expectScene(session, 'an-com-pho');
  expect(snapshot(session)).toEqual(beforeClose);
  session.endCutscene();
  expect(session.cutscene).toBeUndefined();
  expect(session.paused).toBe(false);
  session.openMenu(poi);
  expect(session.buyMeal(mealId())).toBe('success');
  session.closeMenu();
  expectScene(session, 'an-com-pho');
});

it.each(['money', 'menu', 'meal'] as const)('does not queue a meal rejected by %s', (reason) => {
  const { session, poi } = setup(reason === 'menu' ? 'fuel' : 'food');
  session.openMenu(poi);
  if (reason === 'money') session.state.moneyVnd = 0;
  const before = snapshot(session);
  expect(session.buyMeal(reason === 'meal' ? 'missing' : mealId())).toBe(
    reason === 'money' ? 'insufficientFunds' : 'unavailable',
  );
  session.closeMenu();
  expect(session.cutscene).toBeUndefined();
  expect(snapshot(session)).toEqual(before);
});

it('queues a successful repair, and ignores a repair with no fault', () => {
  const { session, poi } = setup('repair');
  session.openMenu(poi);
  expect(session.repair('flatTyre')).toBe('notFaulted');
  session.closeMenu();
  expect(session.cutscene).toBeUndefined();
  session.state.faults = ['flatTyre'];
  session.openMenu(poi);
  expect(session.repair('flatTyre')).toBe('success');
  expect(session.state.faults).toEqual([]);
  session.closeMenu();
  expectScene(session, 'sua-xe');
});

it.each([undefined, 'none', 'injured', 'severe'] as const)(
  'selects homestay presentation from the injury before sleeping: %s',
  (injury) => {
    const { session, poi } = setup('lodging');
    if (injury === undefined) delete session.state.injury;
    else session.state.injury = injury;
    session.openMenu(poi);
    expect(session.stayOvernight()).toBe('success');
    expect(session.state.injury ?? 'none').toBe(injury === 'severe' ? 'injured' : 'none');
    session.closeMenu();
    expectScene(
      session,
      injury === 'injured' || injury === 'severe' ? 'ngu-homestay-cham-soc' : 'ngu-homestay',
    );
  },
);

it('does not queue an unaffordable homestay', () => {
  const { session, poi } = setup('lodging');
  session.state.moneyVnd = 0;
  session.openMenu(poi);
  expect(session.stayOvernight()).toBe('insufficientFunds');
  session.closeMenu();
  expect(session.cutscene).toBeUndefined();
});

it('plays distinct queued scenes in order and deduplicates the care scene', () => {
  const { session, poi } = setup('lodging', sceneIds, 'fog');
  const fogEvent = eventDefs.find((event) => event.trigger.kind === 'fogZone');
  if (!fogEvent) throw new Error('Missing fog event');
  session.state.injury = 'severe';
  session.openMenu(poi);
  for (let i = 0; i < 3; i += 1) expect(session.stayOvernight()).toBe('success');
  const before = snapshot(session);
  session.closeMenu();
  expectScene(session, 'ngu-homestay-cham-soc');
  expect(session.event).toBeUndefined();
  session.endCutscene();
  expectScene(session, 'ngu-homestay');
  expect(session.event).toBeUndefined();
  session.endCutscene();
  expect(session.cutscene).toBeUndefined();
  expect(session.event?.id).toBe(fogEvent.id);
  expect(snapshot(session)).toEqual(before);
});

it('queues first aid only on success and deduplicates uses until the backpack closes', () => {
  const { session } = setup();
  session.toggleBackpack();
  expect(session.consume('first-aid')).toBe('notInBag');
  session.toggleBackpack();
  expect(session.cutscene).toBeUndefined();
  session.inventory = { 'first-aid': 2 };
  session.state.injury = 'severe';
  session.toggleBackpack();
  expect(session.consume('first-aid')).toBe('success');
  expect(session.consume('first-aid')).toBe('success');
  expect(session.cutscene).toBeUndefined();
  expect(session.inventory['first-aid'] ?? 0).toBe(0);
  session.toggleBackpack();
  expectScene(session, 'so-cuu');
  session.endCutscene();
  expect(session.cutscene).toBeUndefined();
});

it('does not queue a scene for another consumed item', () => {
  const { session } = setup();
  session.inventory = { water: 1 };
  session.toggleBackpack();
  expect(session.consume('water')).toBe('success');
  session.toggleBackpack();
  expect(session.cutscene).toBeUndefined();
});

it('shows pending events when a first aid scene is missing from content', () => {
  const { session } = setup('food', [], 'fog');
  const fogEvent = eventDefs.find((event) => event.trigger.kind === 'fogZone');
  if (!fogEvent) throw new Error('Missing fog event');
  session.inventory = { 'first-aid': 1 };
  session.toggleBackpack();
  expect(session.consume('first-aid')).toBe('success');
  expect(session.event).toBeUndefined();
  session.toggleBackpack();
  expect(session.cutscene).toBeUndefined();
  expect(session.event?.id).toBe(fogEvent.id);
});

it('shows pending events after the rescue cutscene ends', () => {
  const { session } = setup('food', sceneIds, 'fog');
  const fogEvent = eventDefs.find((event) => event.trigger.kind === 'fogZone');
  if (!fogEvent) throw new Error('Missing fog event');
  expect(session.cliffFall({ minutes: 150, priceVnd: 400_000 })).toEqual({
    tripOver: false,
    paidVnd: 400_000,
  });
  expectScene(session, 'keo-xe');
  expect(session.event).toBeUndefined();
  session.endCutscene();
  expect(session.activeRescue).toBeUndefined();
  expect(session.event?.id).toBe(fogEvent.id);
});

it.each(['meal', 'repair', 'sleep', 'first-aid', 'cliff'] as const)(
  'skipping or completing %s preserves the entire action result',
  (action) => {
    function run(skip: boolean) {
      const { session, poi, ride } = setup(
        action === 'repair' ? 'repair' : action === 'sleep' ? 'lodging' : 'food',
      );
      if (action === 'cliff') {
        expect(session.cliffFall({ minutes: 150, priceVnd: 400_000 })).toEqual({
          tripOver: false,
          paidVnd: 400_000,
        });
      } else if (action === 'first-aid') {
        session.inventory = { 'first-aid': 1 };
        session.state.injury = 'injured';
        session.toggleBackpack();
        expect(session.consume('first-aid')).toBe('success');
      } else {
        session.openMenu(poi);
        if (action === 'repair') session.state.faults = ['flatTyre'];
        if (action === 'sleep') session.state.injury = 'injured';
        expect(
          action === 'meal'
            ? session.buyMeal(mealId())
            : action === 'repair'
              ? session.repair('flatTyre')
              : session.stayOvernight(),
        ).toBe('success');
      }
      const afterAction = snapshot(session);
      if (action === 'first-aid') session.toggleBackpack();
      else if (action !== 'cliff') session.closeMenu();
      const scene = session.cutscene;
      if (!scene) throw new Error('Expected action cutscene');
      if (!skip) {
        // World owns completion; advance its presentation clock and exercise the same public endpoint.
        vi.spyOn(performance, 'now').mockReturnValue(
          scene.startedAtMs + cutsceneDurationS(scene.definition) * 1000,
        );
        session.commit(ride, { ...ride, distM: ride.distM + 10 }, 1, 0, 0);
      }
      session.endCutscene();
      expect(snapshot(session)).toEqual(afterAction);
      expect(session.cutscene).toBeUndefined();
      return snapshot(session);
    }
    expect(run(true)).toEqual(run(false));
  },
);

it.each([true, false])(
  'defers a pending event until presentation ends (content present: %s)',
  (hasContent) => {
    const { session, poi } = setup('food', hasContent ? sceneIds : [], 'fog');
    const fogEvent = eventDefs.find((event) => event.trigger.kind === 'fogZone');
    if (!fogEvent) throw new Error('Missing fog event');
    session.openMenu(poi);
    expect(session.buyMeal(mealId())).toBe('success');
    expect(session.event).toBeUndefined();
    expect(session.toSave().pendingEventIds).toEqual([fogEvent.id]);
    session.closeMenu();
    if (hasContent) {
      expectScene(session, 'an-com-pho');
      expect(session.event).toBeUndefined();
      session.endCutscene();
    }
    expect(session.cutscene).toBeUndefined();
    expect(session.event?.id).toBe(fogEvent.id);
  },
);

it('skips a missing queued definition and continues to the next available scene', () => {
  const { session, poi } = setup('lodging', ['ngu-homestay']);
  session.state.injury = 'injured';
  session.openMenu(poi);
  expect(session.stayOvernight()).toBe('success');
  expect(session.stayOvernight()).toBe('success');
  session.closeMenu();
  expectScene(session, 'ngu-homestay');
  session.endCutscene();
  expect(session.cutscene).toBeUndefined();
});

it.each([true, false])(
  'exposes rescue presentation ownership (content present: %s)',
  (hasContent) => {
    const { session } = setup('food', hasContent ? sceneIds : []);
    const before = snapshot(session);
    expect(session.cliffFall({ minutes: 150, priceVnd: 400_000 })).toEqual({
      tripOver: false,
      paidVnd: 400_000,
    });
    const rescue = session.activeRescue;
    if (!rescue) throw new Error('Missing rescue');
    expect(rescue.cutscene).toBe(hasContent);
    expect(rescue.paidVnd).toBe(400_000);
    expect(session.state.moneyVnd).toBe(before.state.moneyVnd - 400_000);
    expect(session.state.clockMin).toBe(before.state.clockMin + 150);
    const afterAction = snapshot(session);
    if (hasContent) {
      expectScene(session, 'keo-xe');
      session.endCutscene();
      expect(session.activeRescue).toBeUndefined();
      expect(session.cutscene).toBeUndefined();
      expect(session.paused).toBe(false);
    } else {
      expect(session.cutscene).toBeUndefined();
      session.endCutscene();
      expect(session.activeRescue).toBe(rescue);
      session.endRescue();
      expect(session.activeRescue).toBeUndefined();
    }
    expect(snapshot(session)).toEqual(afterAction);
  },
);

it('keeps a terminal cliff result when its presentation ends', () => {
  const { session } = setup();
  session.difficulty = difficulties.real;
  session.state.injury = 'severe';
  expect(session.cliffFall({ minutes: 240, priceVnd: 600_000 })).toEqual({
    tripOver: true,
    paidVnd: 0,
  });
  expectScene(session, 'keo-xe');
  const afterAction = snapshot(session);
  session.endCutscene();
  expect(session.activeRescue).toBeUndefined();
  expect(session.finished).toBe(true);
  expect(session.endedByCliff).toBe(true);
  expect(session.paused).toBe(true);
  expect(snapshot(session)).toEqual(afterAction);
});
