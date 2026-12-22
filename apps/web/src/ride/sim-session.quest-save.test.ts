import { afterEach, expect, it, vi } from 'vitest';
import {
  bikes,
  defaultMotorbike,
  difficulties,
  economy,
  items,
  maintenanceVnd,
  packLimits,
  quests,
} from '@phuot/content';
import {
  finalizePrep,
  type Quest,
  type QuestLog,
  type RideState,
  type Route,
  type Room,
} from '@phuot/shared';
import { SimSession } from './sim-session';
import { useGameStore } from '../state/game-store';
const route: Route = {
  schemaVersion: 1,
  id: 'test-route',
  name: 'Test',
  attribution: [],
  generatedAt: '2026-01-01T00:00:00Z',
  origin: { lat: 0, lon: 0 },
  lengthM: 10_000,
  points: [0, 10_000].map((distM) => ({ distM, x: distM, y: 0, elevM: 0, lat: 0, lon: 0 })),
  stops: [0, 1000, 10_000].map((distM) => ({
    id: `stop-${distM}`,
    name: 'Stop',
    kind: 'rest',
    distM,
    lat: 0,
    lon: 0,
    offsetM: 0,
  })),
};

function setup(catalog?: readonly Quest[]) {
  const ride: RideState = { distM: 0, lateralM: 0, speedMps: 0, leanRad: 0 };
  return new SimSession(
    defaultMotorbike,
    difficulties,
    new URLSearchParams(),
    ride,
    {
      economy,
      haGiangPois: { ...route, routeId: route.id, pois: [] },
      ...(catalog === undefined ? {} : { quests: catalog }),
    },
    route,
    { write: () => true },
  );
}
function start(session: SimSession, bikeId = 'wave') {
  const bike = bikes.find((entry) => entry.id === bikeId);
  if (bike === undefined) throw new Error('Missing bike');
  const result = finalizePrep({
    difficulty: session.difficulty,
    seed: session.seed,
    startWeekday: 6,
    bike: bike,
    maintain: [],
    inventory: { water: 2, camera: 1 },
    catalog: items,
    limits: packLimits,
    maintenancePrices: maintenanceVnd,
  });
  if (!result.ok) throw new Error(result.reason);
  session.startPrepared(result, { bikeId });
  session.difficulty.failuresEnabled = false;
}

afterEach(() => {
  useGameStore.setState(null, true);
  vi.unstubAllGlobals();
});
const log: QuestLog = {
  active: [{ questId: 'letter', stepIndex: 0, damaged: true }],
  doneIds: ['removed-done'],
};
const room: Room = {
  code: 'ABC234',
  hostId: '6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b',
  seed: 777,
  difficultyId: 'real',
  status: 'riding',
};
it('initializes independent empty logs and defaults content to real quests', () => {
  const a = setup();
  const b = setup();
  expect(a.questLog).toEqual({ active: [], doneIds: [] });
  expect(a.content.quests).toEqual(quests);
  a.questLog.doneIds.push('done');
  expect(b.questLog).toEqual({ active: [], doneIds: [] });
});
it('omits quests for empty log and never includes keepsakes', () => {
  const session = setup();
  start(session);
  expect(Object.hasOwn(session.toSave(), 'quests')).toBe(false);
  expect(Object.hasOwn(session.toSave(), 'keepsakes')).toBe(false);
});
it.each([log, { active: [], doneIds: ['done'] }, { active: log.active, doneIds: [] }])(
  'saves a deep independent copy for %j',
  (input) => {
    const session = setup();
    start(session);
    session.questLog = structuredClone(input);
    const save = session.toSave();
    expect(save).toHaveProperty('quests', input);
    session.questLog.active.forEach((p) => {
      p.damaged = false;
      p.stepIndex = 4;
    });
    session.questLog.active.push({ questId: 'new', stepIndex: 0, damaged: false });
    session.questLog.doneIds.push('new-done');
    expect(save).toHaveProperty('quests', input);
  },
);
it('startPrepared clears preexisting progress and completed ids', () => {
  const session = setup();
  session.questLog = structuredClone(log);
  start(session);
  expect(session.questLog).toEqual({ active: [], doneIds: [] });
});
for (const group of [false, true]) {
  it('restores legacy empty log: group=' + group, () => {
    const source = setup();
    if (group) expect(source.enterGroup(room)).toBe(true);
    start(source);
    const target = setup();
    target.questLog = structuredClone(log);
    expect(group ? target.resumeGroup(room, source.toSave()) : target.resume(source.toSave())).toBe(
      'success',
    );
    expect(target.questLog).toEqual({ active: [], doneIds: [] });
  });
  it('reconciles against injected content and isolates save: group=' + group, () => {
    const template = quests[0];
    if (template === undefined) throw new Error('Missing quest');
    const quest = { ...template, id: 'custom-content-quest' };
    const source = setup();
    if (group) expect(source.enterGroup(room)).toBe(true);
    start(source);
    const savedLog: QuestLog = {
      active: [
        { questId: quest.id, stepIndex: 0, damaged: true },
        { questId: 'removed', stepIndex: 0, damaged: false },
        { questId: 'shortened', stepIndex: 1, damaged: false },
      ],
      doneIds: ['unknown-done'],
    };
    const save = { ...source.toSave(), quests: savedLog };
    const before = structuredClone(save);
    const target = setup([quest, { ...quest, id: 'shortened', steps: quest.steps.slice(0, 1) }]);
    expect(group ? target.resumeGroup(room, save) : target.resume(save)).toBe('success');
    expect(target.questLog).toEqual({
      active: [{ questId: quest.id, stepIndex: 0, damaged: true }],
      doneIds: ['unknown-done'],
    });
    expect(save).toEqual(before);
    target.questLog.active.forEach((p) => {
      p.damaged = false;
    });
    target.questLog.doneIds.push('later');
    expect(save).toEqual(before);
  });
}

it('starting a new trip preserves the separately stored keepsake collection', () => {
  const raw = JSON.stringify({ version: 1, ids: ['removed-keepsake'] });
  const entries = new Map([['phuot-chibi:keepsakes:v1', raw]]);
  const local = {
    getItem: vi.fn((key: string) => entries.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => {
      entries.set(key, value);
    }),
    removeItem: vi.fn((key: string) => {
      entries.delete(key);
    }),
  };
  vi.stubGlobal('window', { localStorage: local });
  const session = setup();
  session.questLog = structuredClone(log);
  start(session);
  expect(entries.get('phuot-chibi:keepsakes:v1')).toBe(raw);
  expect(local.removeItem).not.toHaveBeenCalled();
  expect(Object.hasOwn(session.toSave(), 'keepsakes')).toBe(false);
});

it('resume reconciles with default real content when no catalog is supplied', () => {
  const quest = quests[0];
  if (quest === undefined) throw new Error('Missing quest');
  const source = setup();
  start(source);
  const savedLog: QuestLog = {
    active: [{ questId: quest.id, stepIndex: 0, damaged: true }],
    doneIds: ['unknown'],
  };
  const save = { ...source.toSave(), quests: savedLog };
  const target = setup();
  expect(target.resume(save)).toBe('success');
  expect(target.questLog).toEqual(savedLog);
  savedLog.active[0] = { questId: 'mutated', stepIndex: 8, damaged: false };
  savedLog.doneIds.push('later');
  expect(target.questLog).toEqual({
    active: [{ questId: quest.id, stepIndex: 0, damaged: true }],
    doneIds: ['unknown'],
  });
});
