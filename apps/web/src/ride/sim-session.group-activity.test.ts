import { afterEach, expect, it, vi } from 'vitest';
import {
  defaultMotorbike,
  cutscenes,
  difficulties,
  economy,
  haGiangPois,
  haGiangRoute,
  mealCutscenes,
} from '@phuot/content';
import type { Poi } from '@phuot/shared';
import { SimSession } from './sim-session';
import { useGameStore } from '../state/game-store';

function setup(kind: Poi['kind'] = 'food') {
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
  const session = new SimSession(
    defaultMotorbike,
    difficulties,
    new URLSearchParams('seed=1&weather=clear'),
    { distM: poi.distM, lateralM: 0, speedMps: 0, leanRad: 0 },
    { economy, haGiangPois: { ...haGiangPois, pois: [poi] }, cutscenes, mealCutscenes },
    haGiangRoute,
    { write: () => true },
  );
  session.state.moneyVnd = 2_000_000;
  session.state.stamina = 40;
  return { session, poi };
}

function mealId() {
  const meal = economy.meals[0];
  if (!meal) throw new Error('Missing meal');
  return meal.id;
}

afterEach(() => {
  useGameStore.setState(null, true);
  vi.restoreAllMocks();
});

it('reports riding, eating, and returns to riding after the cutscene', () => {
  const { session, poi } = setup();
  expect(session.groupActivity).toEqual({ activity: 'riding' });
  session.openMenu(poi);
  expect(session.groupActivity).toEqual({ activity: 'busy' });
  expect(session.buyMeal(mealId())).toBe('success');
  session.closeMenu();
  expect(session.groupActivity).toEqual({ activity: 'eating' });
  session.endCutscene();
  expect(session.groupActivity).toEqual({ activity: 'riding' });
});

it('reports repairing and sleeping for the matching completed actions', () => {
  const repair = setup('repair');
  repair.session.state.faults = ['flatTyre'];
  repair.session.openMenu(repair.poi);
  expect(repair.session.repair('flatTyre')).toBe('success');
  repair.session.closeMenu();
  expect(repair.session.groupActivity).toEqual({ activity: 'repairing' });
  repair.session.endCutscene();

  const healthy = setup('lodging');
  healthy.session.openMenu(healthy.poi);
  expect(healthy.session.stayOvernight()).toBe('success');
  healthy.session.closeMenu();
  expect(healthy.session.groupActivity).toEqual({ activity: 'sleeping' });
  healthy.session.endCutscene();

  const injured = setup('lodging');
  injured.session.state.injury = 'injured';
  injured.session.openMenu(injured.poi);
  expect(injured.session.stayOvernight()).toBe('success');
  injured.session.closeMenu();
  expect(injured.session.groupActivity).toEqual({ activity: 'sleeping' });
});

it('reports first aid after using the kit and closing the backpack', () => {
  const { session } = setup();
  session.inventory = { 'first-aid': 1 };
  session.state.injury = 'severe';
  session.toggleBackpack();
  expect(session.consume('first-aid')).toBe('success');
  expect(session.groupActivity).toEqual({ activity: 'busy' });
  session.toggleBackpack();
  expect(session.groupActivity).toEqual({ activity: 'first-aid' });
  session.endCutscene();
  expect(session.groupActivity).toEqual({ activity: 'riding' });
});

it('reports the active crash tier and rescue activity', () => {
  const crash = setup();
  expect(crash.session.crash(50)).toBe(true);
  const tier = crash.session.activeCrash?.tier;
  if (!tier) throw new Error('Expected active crash');
  expect(crash.session.groupActivity).toEqual({ activity: 'crash', crashTier: tier });

  const rescue = setup();
  expect(rescue.session.cliffFall({ minutes: 150, priceVnd: 400_000 })).not.toBeNull();
  expect(rescue.session.groupActivity).toEqual({ activity: 'rescue' });
});
