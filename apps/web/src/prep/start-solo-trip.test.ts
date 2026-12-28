import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  bikes,
  defaultMotorbike,
  difficulties,
  economy,
  haGiangPois,
  haGiangRoute,
  items,
  maintenanceVnd,
  packLimits,
} from '@phuot/content';
import { finalizePrep, type PrepChoice, type Room } from '@phuot/shared';
import { PREP_CHOICE_KEY } from '../lib/prep-choice-storage';
import { SAVE_KEY } from '../lib/save-storage';
import { SimSession } from '../ride/sim-session';
import { useGameStore } from '../state/game-store';
import { useTitleStore } from '../title/title-store';
import { startTrip } from './start-solo-trip';

const OLD_TRIP = '{"version":99}';
const room: Room = {
  code: 'ABC234',
  hostId: '6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b',
  difficultyId: 'phuot',
  seed: 777,
  status: 'riding',
};
const choice: PrepChoice = { difficultyId: 'phuot', bikeId: 'wave', inventory: {}, maintain: [] };
let entries: Map<string, string>;

beforeEach(() => {
  entries = new Map();
  vi.stubGlobal('window', {
    location: { search: '' },
    localStorage: {
      getItem: (key: string) => entries.get(key) ?? null,
      setItem: (key: string, value: string) => void entries.set(key, value),
      removeItem: (key: string) => void entries.delete(key),
    },
  });
  useTitleStore.setState({ open: false });
});
afterEach(() => {
  vi.unstubAllGlobals();
  useGameStore.setState(null, true);
});

function depart(group: boolean) {
  const session = new SimSession(
    defaultMotorbike,
    difficulties,
    new URLSearchParams(),
    { distM: 0, lateralM: 0, speedMps: 0, leanRad: 0 },
    { economy, haGiangPois },
    haGiangRoute,
    { write: () => true, writeGroup: () => true },
  );
  if (group) expect(session.enterGroup(room)).toBe(true);
  const bike = bikes.find((entry) => entry.id === 'wave');
  if (bike === undefined) throw new Error('Thiếu xe Wave');
  const result = finalizePrep({
    difficulty: session.difficulty,
    seed: session.seed,
    startWeekday: 6,
    bike,
    maintain: [],
    inventory: {},
    catalog: items,
    limits: packLimits,
    maintenancePrices: maintenanceVnd,
  });
  if (!result.ok) throw new Error(result.reason);
  startTrip(session, () => {}, { result, choice, seasonId: 'hoa-cai', startClockMin: 1062 });
  return session;
}

it('starts a group ride while an own trip is unfinished, and leaves that trip alone', () => {
  entries.set(SAVE_KEY, OLD_TRIP);
  const session = depart(true);
  expect(session.preparing).toBe(false);
  expect(useTitleStore.getState().open).toBe(false);
  expect(entries.get(SAVE_KEY)).toBe(OLD_TRIP);
  expect(entries.has(PREP_CHOICE_KEY)).toBe(false);
});

it('returns to the title instead of replacing an unfinished own trip', () => {
  entries.set(SAVE_KEY, OLD_TRIP);
  const session = depart(false);
  expect(session.preparing).toBe(true);
  expect(useTitleStore.getState().open).toBe(true);
  expect(entries.get(SAVE_KEY)).toBe(OLD_TRIP);
});

it('starts alone and remembers the choice when there is no trip', () => {
  const session = depart(false);
  expect(session.preparing).toBe(false);
  expect(session.state.clockMin).toBe(1062);
  expect(JSON.parse(entries.get(PREP_CHOICE_KEY) ?? 'null')).toMatchObject(choice);
});
