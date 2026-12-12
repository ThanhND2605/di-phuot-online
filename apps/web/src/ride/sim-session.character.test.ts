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
import {
  DEFAULT_CHARACTER_LOOK,
  finalizePrep,
  parseSave,
  serializeSave,
  withGender,
} from '@phuot/shared';
import type { CharacterLook, Room, SaveGame } from '@phuot/shared';
import { useCharacterStore } from '../state/character-store';
import { useGameStore } from '../state/game-store';
import { SimSession } from './sim-session';

const look: CharacterLook = {
  ...withGender(DEFAULT_CHARACTER_LOOK, 'female'),
  hairId: 'twin-buns',
  helmetId: 'adventure',
  shirtColor: 'lavender',
  pantsColor: 'mint',
  helmetColor: 'lemon',
};
const room: Room = {
  code: 'ABC234',
  hostId: 'host',
  difficultyId: 'phuot',
  seed: 777,
  status: 'riding',
};
function setup(group = false) {
  const write = vi.fn<(save: SaveGame) => boolean>(() => true);
  const writeGroup = vi.fn<(code: string, save: SaveGame) => boolean>(() => true);
  const session = new SimSession(
    defaultMotorbike,
    difficulties,
    new URLSearchParams(group ? 'net=local' : ''),
    { distM: 0, lateralM: 0, speedMps: 0, leanRad: 0 },
    { economy, haGiangPois },
    haGiangRoute,
    { write, writeGroup },
  );
  return { session, write, writeGroup };
}
function start(session: SimSession) {
  const bike = bikes.find((entry) => entry.id === 'wave');
  if (bike === undefined) throw new Error('Missing bike');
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
  session.startPrepared(result);
}
beforeEach(() => {
  vi.stubGlobal('window', { localStorage: { setItem: vi.fn() } });
  useCharacterStore.setState({ look: { ...DEFAULT_CHARACTER_LOOK }, hasLocalChoice: false });
});
afterEach(() => {
  useCharacterStore.setState({ look: { ...DEFAULT_CHARACTER_LOOK }, hasLocalChoice: false });
  useGameStore.setState(null, true);
  vi.unstubAllGlobals();
});

it.each([false, true])('writes the current look on every save (group=%s)', (group) => {
  const { session, write, writeGroup } = setup(group);
  if (group) expect(session.enterGroup(room)).toBe(true);
  useCharacterStore.getState().setLook(look);
  start(session);
  const saved = group ? writeGroup.mock.calls.at(-1)?.[1] : write.mock.calls.at(-1)?.[0];
  if (saved === undefined) throw new Error('Missing save');
  expect(saved.character).toEqual(look);
  useCharacterStore.getState().setLook(DEFAULT_CHARACTER_LOOK);
  expect(session.saveNow()).toBe(true);
  const updated = group ? writeGroup.mock.calls.at(-1)?.[1] : write.mock.calls.at(-1)?.[0];
  if (updated === undefined) throw new Error('Missing updated save');
  expect(updated.character).toEqual(DEFAULT_CHARACTER_LOOK);
  expect(saved.character).toEqual(look);
});

for (const group of [false, true]) {
  it.each(['missing', 'chosen', 'legacy'] as const)(
    'restores %s choice (group=' + group + ')',
    (choice) => {
      const source = setup(group);
      if (group) source.session.enterGroup(room);
      start(source.session);
      const save = source.session.toSave();
      save.character = look;
      if (choice === 'legacy') delete save.character;
      if (choice === 'chosen') useCharacterStore.getState().setLook(DEFAULT_CHARACTER_LOOK);
      const target = setup(group).session;
      expect(group ? target.resumeGroup(room, save) : target.resume(save)).toBe('success');
      expect(useCharacterStore.getState().look).toEqual(
        choice === 'missing' ? look : DEFAULT_CHARACTER_LOOK,
      );
      expect(useCharacterStore.getState().hasLocalChoice).toBe(choice !== 'legacy');
    },
  );
}

it('keeps parseSave rejection of corrupt character data', () => {
  const { session } = setup();
  start(session);
  const serialized = serializeSave(session.toSave());
  const save: unknown = JSON.parse(serialized);
  if (typeof save !== 'object' || save === null) throw new Error('Missing save object');
  expect(parseSave(JSON.stringify({ ...save, character: { ...look, hairId: 'crew' } })).ok).toBe(
    false,
  );
});
