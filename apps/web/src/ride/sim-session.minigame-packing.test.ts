import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  bikes,
  defaultMotorbike,
  difficulties,
  economy,
  haGiangNetwork,
  haGiangPois,
  haGiangRoute,
  items,
  maintenanceVnd,
  packLimits,
  quests,
} from '@phuot/content';
import {
  createPacking,
  dropPacking,
  finalizePrep,
  gradeScore,
  movePacking,
  PACKING_CONFIG,
  packingPiece,
  packingScore,
  parseSave,
  poiSegmentId,
  questPackingCargo,
  rotatePacking,
  serializeSave,
  timeOfDay,
  type MiniGameGrade,
  type NetRideState,
  type PackingState,
  type Quest,
  type QuestCargo,
  type QuestPlace,
  type Room,
  type RoundOutcome,
  type SaveGame,
  type TandemState,
} from '@phuot/shared';
import { SimSession } from './sim-session';
import { useGameStore } from '../state/game-store';

afterEach(() => {
  useGameStore.setState(null, true);
  vi.restoreAllMocks();
});

const BONUS = 10_000;
const MONEY = 2_000_000;
const stop = (id: string): QuestPlace => ({ kind: 'stop', segmentId: haGiangRoute.id, id });
const giver = stop('tp-ha-giang');
const middle = stop('doc-bac-sum');
const target = stop('cong-troi-quan-ba');

const parcel: QuestCargo = { id: 'parcel', size: 'small', volumeL: 4, weightKg: 2 };
const crate = (slots: number, weightKg: number): QuestCargo => ({
  id: 'crate',
  size: 'bulky',
  slots,
  weightKg,
});
function quest(id: string, cargo: QuestCargo[] = [parcel], over: Partial<Quest> = {}): Quest {
  return {
    id,
    giver,
    steps: [{ id: 'deliver', type: 'deliver', to: target, cargo }],
    rewardVnd: 61_000,
    keepsakeIds: [],
    ...over,
  };
}
const letter = quest('letter');
const looking = quest('looking', [], { steps: [{ id: 'look', type: 'visit', at: target }] });

const room: Room = {
  code: 'ABC234',
  hostId: '6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b',
  seed: 777,
  difficultyId: 'relaxed',
  seasonId: 'hoa-dao',
  status: 'riding',
};

function setup(catalog: readonly Quest[] = [letter]) {
  const ride: NetRideState = {
    segmentId: haGiangRoute.id,
    distM: 0,
    dir: 1,
    odometerM: 0,
    lateralM: 0,
    speedMps: 0,
    leanRad: 0,
  };
  const write = vi.fn<(save: SaveGame) => boolean>(() => true);
  const writeGroup = vi.fn<(code: string, save: SaveGame) => boolean>(() => true);
  const session = new SimSession(
    defaultMotorbike,
    difficulties,
    new URLSearchParams(),
    ride,
    { economy, haGiangPois, network: haGiangNetwork, quests: catalog },
    haGiangRoute,
    {
      write,
      writeGroup,
      loadKeepsakes: () => ({ ok: true, value: [] }),
      addKeepsakes: (ids) => ({ ok: true, value: [...ids] }),
    },
    () => Date.UTC(2026, 2, 10),
  );
  return { session, ride, write, writeGroup };
}
type Context = ReturnType<typeof setup>;

function start(
  { session }: Context,
  seasonId: NonNullable<Quest['seasonIds']>[number] = 'hoa-dao',
) {
  const bike = bikes.find((entry) => entry.id === 'wave');
  if (bike === undefined) throw new Error('Missing bike');
  const prep = finalizePrep({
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
  if (!prep.ok) throw new Error(prep.reason);
  session.startPrepared(prep, { bikeId: bike.id, seasonId });
  session.state.moneyVnd = MONEY;
}

function visit({ session, ride }: Context, place: QuestPlace) {
  session.closeMenu();
  session.endCutscene();
  const found =
    place.kind === 'stop'
      ? haGiangNetwork.segments
          .find((segment) => segment.id === place.segmentId)
          ?.stops.find((entry) => entry.id === place.id)
      : haGiangPois.pois.find(
          (entry) =>
            entry.id === place.id && poiSegmentId(entry, haGiangRoute.id) === place.segmentId,
        );
  if (found === undefined) throw new Error(`Unknown place ${place.id}`);
  Object.assign(ride, { segmentId: place.segmentId, distM: found.distM, speedMps: 0, dir: 1 });
  session.openMenu(found);
  // openMenu refuses silently, so every scene proves which menu it is really testing.
  expect(session.menu?.id).toBe(place.id);
}

/** A fresh trip with the giver's menu open and no writes counted yet. */
function atGiver(catalog?: readonly Quest[], place = giver): Context {
  const context = setup(catalog);
  start(context);
  visit(context, place);
  context.write.mockClear();
  return context;
}

const today = (session: SimSession) => timeOfDay(session.state.clockMin).day;
function result(
  session: SimSession,
  grade: MiniGameGrade = 'good',
  at: { gameId?: string; placeId?: string; day?: number } = {},
): RoundOutcome {
  return {
    type: 'result',
    grade,
    gameId: 'packing',
    placeId: giver.id,
    day: today(session),
    ...at,
  };
}
const skipped: RoundOutcome = { type: 'skipped', gameId: 'packing' };
const claimFor = (session: SimSession, placeId = giver.id) => ({
  gameId: 'packing',
  placeId,
  day: today(session),
});

const plain = (questId: string) => ({ questId, stepIndex: 0, damaged: false });
const packed = (questId: string) => ({ ...plain(questId), packingBonusVnd: BONUS });
const rewarded = { status: 'success', rewarded: true };
const accepted = { status: 'success', rewarded: false };
const refused = (status: string) => ({ status, rewarded: false });

/** Runs a refused action and proves it left the trip alone and wrote nothing. */
function expectUntouched({ session, write }: Context, run: () => void) {
  const before = session.toSave(1);
  write.mockClear();
  run();
  expect(session.toSave(1)).toEqual(before);
  expect(write).not.toHaveBeenCalled();
}

/** Hands over at the open menu and returns the money that reached the wallet. */
function handOver({ session }: Context): number {
  const before = session.state.moneyVnd;
  expect(session.talkQuest()).toBe('success');
  return session.state.moneyVnd - before;
}

function roundTrip(save: SaveGame): SaveGame {
  const parsed = parseSave(serializeSave(save));
  if (!parsed.ok) throw new Error(parsed.reason);
  return parsed.save;
}

function pair(session: SimSession) {
  const state: TandemState = {
    kind: 'paired',
    role: 'driver',
    partnerId: 'peer',
    epoch: 1,
    partnerConnected: true,
    partnerLastSeenMs: 0,
  };
  session.setTandem({ state: () => state, publishBikeState: () => {} });
}

describe('when the packing game opens', () => {
  it('opens for an offered delivery at its giver only, and looking changes nothing', () => {
    const context = setup([letter, looking]);
    const { session } = context;
    expect(session.canPlayPackingMiniGame('letter')).toBe(false);
    start(context);
    expect(session.canPlayPackingMiniGame('letter')).toBe(false);
    visit(context, target);
    expect(session.canPlayPackingMiniGame('letter')).toBe(false);
    visit(context, giver);
    expectUntouched(context, () => {
      expect(session.canPlayPackingMiniGame('letter')).toBe(true);
      expect(session.canPlayPackingMiniGame('looking')).toBe(false);
      expect(session.canPlayPackingMiniGame('missing')).toBe(false);
    });
    session.finished = true;
    expect(session.canPlayPackingMiniGame('letter')).toBe(false);
  });

  it('closes once the quest is active and opens again after giving it up', () => {
    const { session } = atGiver();
    expect(session.acceptQuest('letter')).toBe('success');
    expect(session.canPlayPackingMiniGame('letter')).toBe(false);
    expect(session.abandonQuest('letter')).toBe('success');
    expect(session.canPlayPackingMiniGame('letter')).toBe(true);
  });
});

describe('settling the packing game', () => {
  it('accepts with the bonus and claim in one save, paying nothing yet', () => {
    const { session, write } = atGiver();
    expect(session.settlePackingMiniGame('letter', result(session))).toEqual(rewarded);
    expect(session.questLog).toStrictEqual({ active: [packed('letter')], doneIds: [] });
    expect(session.state.moneyVnd).toBe(MONEY);
    expect(write).toHaveBeenCalledTimes(1);
    expect(write.mock.lastCall?.[0]).toMatchObject({
      quests: { active: [packed('letter')] },
      miniGameClaims: [claimFor(session)],
    });
    expect(useGameStore.getState()?.questLog).toEqual(session.questLog);
  });

  it.each<{ name: string; grade?: MiniGameGrade }>([
    { name: 'skip' },
    { name: 'low', grade: 'low' },
    { name: 'pass', grade: 'pass' },
  ])('accepts exactly like the plain button on $name', ({ grade }) => {
    const { session, write } = atGiver();
    const control = atGiver();
    expect(control.session.acceptQuest('letter')).toBe('success');
    const outcome = grade ? result(session, grade) : skipped;
    const before = structuredClone(session.state);
    expect(session.settlePackingMiniGame('letter', outcome)).toEqual(accepted);
    expect(write).toHaveBeenCalledTimes(1);
    expect(session.questLog).toStrictEqual(control.session.questLog);
    expect(session.state).toEqual(before);
    expect(Object.hasOwn(session.toSave(), 'miniGameClaims')).toBe(false);
  });

  it.each<{ name: string; at: { gameId?: string; placeId?: string; dayOffset?: number } }>([
    { name: 'another game', at: { gameId: 'weave' } },
    { name: 'another place', at: { placeId: target.id } },
    { name: 'yesterday', at: { dayOffset: -1 } },
    { name: 'tomorrow', at: { dayOffset: 1 } },
  ])('refuses a result from $name', ({ at: { dayOffset = 0, ...at } }) => {
    const context = atGiver();
    const { session } = context;
    const stale = result(session, 'good', { ...at, day: today(session) + dayOffset });
    expectUntouched(context, () => {
      expect(session.settlePackingMiniGame('letter', stale)).toEqual(refused('unavailable'));
    });
    expect(session.settlePackingMiniGame('letter', result(session))).toEqual(rewarded);
  });

  it('refuses a skip from another game, a quest without cargo and an unknown quest', () => {
    const context = atGiver([letter, looking]);
    const { session } = context;
    expectUntouched(context, () => {
      for (const [id, outcome] of [
        ['letter', { type: 'skipped', gameId: 'corn' }],
        ['looking', result(session)],
        ['looking', skipped],
        ['missing', result(session)],
      ] as const) {
        expect(session.settlePackingMiniGame(id, outcome)).toEqual(refused('unavailable'));
      }
    });
    context.session.closeMenu();
    expect(session.settlePackingMiniGame('letter', result(session))).toEqual(
      refused('unavailable'),
    );
  });
});

describe('a good load never bends the quest rules', () => {
  const active = (...ids: string[]) => ({ active: ids.map(plain), doneIds: [] });
  it.each<{ reason: string; quest?: Quest; arrange?: (context: Context) => void }>([
    { reason: 'wrongPlace', arrange: (context) => visit(context, target) },
    { reason: 'wrongSeason', quest: quest('letter', [parcel], { seasonIds: ['tam-giac-mach'] }) },
    { reason: 'alreadyActive', arrange: ({ session }) => (session.questLog = active('letter')) },
    {
      reason: 'alreadyDone',
      arrange: ({ session }) => (session.questLog = { active: [], doneIds: ['letter'] }),
    },
    { reason: 'tooMany', arrange: ({ session }) => (session.questLog = active('a', 'b', 'c')) },
    { reason: 'overVolume', quest: quest('letter', [{ ...parcel, volumeL: 40.1 }]) },
    { reason: 'overWeight', quest: quest('letter', [{ ...parcel, weightKg: 15.1 }]) },
    { reason: 'overRackSlots', quest: quest('letter', [crate(2, 10)]), arrange: tandem },
    { reason: 'overRackWeight', quest: quest('letter', [crate(1, 15.1)]), arrange: tandem },
  ])('stays shut and claims nothing on $reason', ({ reason, quest: entry = letter, arrange }) => {
    const context = atGiver([entry]);
    const { session } = context;
    arrange?.(context);
    expectUntouched(context, () => {
      expect(session.canPlayPackingMiniGame('letter')).toBe(false);
      expect(session.settlePackingMiniGame('letter', result(session))).toEqual(refused(reason));
      expect(session.settlePackingMiniGame('letter', skipped)).toEqual(refused(reason));
      expect(session.acceptQuest('letter')).toBe(reason);
    });
  });
  function tandem({ session }: Context) {
    pair(session);
  }

  it('keeps the daily reward available after a refused load', () => {
    const { session } = atGiver([quest('heavy', [{ ...parcel, weightKg: 16 }]), letter]);
    expect(session.settlePackingMiniGame('heavy', result(session))).toEqual(refused('overWeight'));
    expect(session.settlePackingMiniGame('letter', result(session))).toEqual(rewarded);
  });

  it('still forbids fast travel while the packed cargo is on the bike', () => {
    const { session } = atGiver();
    session.settlePackingMiniGame('letter', result(session));
    expect(session.fastTravel()).toBe('questCargo');
    expect(session.abandonQuest('letter')).toBe('success');
    expect(['success', 'interrupted']).toContain(session.fastTravel());
  });
});

describe('one packing reward per place and day', () => {
  it('drops the bonus on giving up and does not grant it again that day', () => {
    const context = atGiver();
    const { session } = context;
    session.settlePackingMiniGame('letter', result(session));
    expect(session.abandonQuest('letter')).toBe('success');
    expect(session.toSave().miniGameClaims).toEqual([claimFor(session)]);

    expect(session.settlePackingMiniGame('letter', result(session))).toEqual(accepted);
    expect(session.questLog.active).toStrictEqual([plain('letter')]);
    expect(session.toSave().miniGameClaims).toEqual([claimFor(session)]);
    visit(context, target);
    expect(handOver(context)).toBe(61_000);
  });

  it('shares the reward between quests of one giver, not between givers', () => {
    const context = atGiver([
      letter,
      quest('second'),
      quest('elsewhere', [parcel], { giver: middle }),
    ]);
    const { session } = context;
    expect(session.settlePackingMiniGame('letter', result(session))).toEqual(rewarded);
    expect(session.settlePackingMiniGame('second', result(session))).toEqual(accepted);
    visit(context, middle);
    const there = result(session, 'good', { placeId: middle.id });
    expect(session.settlePackingMiniGame('elsewhere', there)).toEqual(rewarded);
    expect(session.questLog.active).toStrictEqual([
      packed('letter'),
      plain('second'),
      packed('elsewhere'),
    ]);
    expect(session.toSave().miniGameClaims).toEqual([
      claimFor(session),
      claimFor(session, middle.id),
    ]);
    visit(context, target);
    expect(handOver(context)).toBe(3 * 61_000 + 2 * BONUS);
  });

  it('grants again the next day without stacking', () => {
    const context = atGiver();
    const { session } = context;
    session.settlePackingMiniGame('letter', result(session));
    session.abandonQuest('letter');
    session.state = { ...session.state, clockMin: session.state.clockMin + 1440 };
    expect(session.settlePackingMiniGame('letter', result(session))).toEqual(rewarded);
    visit(context, target);
    expect(handOver(context)).toBe(71_000);
  });
});

describe('the bonus through a whole trip', () => {
  it.each([false, true])('survives a reload and pays with the final step (group=%s)', (group) => {
    const twoStops = quest('letter', [parcel], {
      steps: [
        { id: 'first', type: 'deliver', to: middle, cargo: [parcel] },
        { id: 'second', type: 'deliver', to: target, cargo: [crate(1, 10)] },
      ],
    });
    const first = setup([twoStops]);
    if (group) expect(first.session.enterGroup(room)).toBe(true);
    start(first);
    visit(first, giver);
    expect(first.session.settlePackingMiniGame('letter', result(first.session))).toEqual(rewarded);
    visit(first, middle);
    expect(handOver(first)).toBe(0);
    const written = group ? first.writeGroup.mock.lastCall?.[1] : first.write.mock.lastCall?.[0];
    if (written === undefined) throw new Error('The delivery did not write a trip save');
    const saved = roundTrip(written);

    const next = setup([twoStops]);
    expect(group ? next.session.resumeGroup(room, saved) : next.session.resume(saved)).toBe(
      'success',
    );
    expect(next.session.questLog.active).toStrictEqual([{ ...packed('letter'), stepIndex: 1 }]);
    expect(next.session.toSave().miniGameClaims).toEqual([claimFor(next.session)]);
    visit(next, target);
    expect(handOver(next)).toBe(71_000);
    expect(next.session.questNotice?.rewards).toEqual([
      { questId: 'letter', moneyVnd: 71_000, keepsakeIds: [] },
    ]);
    expect(next.session.questLog).toEqual({ active: [], doneIds: ['letter'] });
    expect(next.session.talkQuest()).toBe('unavailable');
  });

  it('halves reward and bonus together after a heavy crash, and says so', () => {
    const first = atGiver();
    first.session.settlePackingMiniGame('letter', result(first.session));
    first.session.closeMenu();
    first.session.endCutscene();
    expect(first.session.crash(50)).toBe(true);
    // The crash may queue a breakdown card that would keep the menu shut; it is not under test.
    const saved = roundTrip({ ...first.session.toSave(), pendingEventIds: [] });

    const next = setup();
    expect(next.session.resume(saved)).toBe('success');
    visit(next, target);
    // (61.000 + 10.000) / 2 = 35.500, rounded up to a thousand.
    expect(handOver(next)).toBe(36_000);
    expect(next.session.questNotice?.rewards.map((reward) => reward.moneyVnd)).toEqual([36_000]);
  });
});

const deliveries = quests.filter((entry) => entry.steps.some((step) => step.type === 'deliver'));

/** Every way to place the whole cargo, reached only with the player's own controls. */
function everyLoad(state: PackingState): MiniGameGrade[] {
  if (state.phase === 'done') return [gradeScore(PACKING_CONFIG, packingScore(state))];
  return [state, rotatePacking(state, 0)].flatMap((facing) => {
    const loads: MiniGameGrade[] = [];
    let at = facing;
    for (let steps = 0; steps < 4; steps += 1) {
      loads.push(...everyLoad(dropPacking(at, 0)));
      const next = movePacking(at, 1, 0);
      if (packingPiece(next)?.column === packingPiece(at)?.column) break;
      at = next;
    }
    return loads;
  });
}

describe('real delivery quests', () => {
  it('cover one and two parcels', () => {
    expect(deliveries.map((entry) => [entry.id, questPackingCargo(entry).length])).toEqual([
      ['thu-len-cao-nguyen', 1],
      ['mat-ong-dau-mua', 2],
      ['cuon-vo-cho-lop-hoc', 2],
      ['soi-lanh-det-do', 1],
      ['hat-giong-tam-giac-mach', 2],
    ]);
  });

  describe.each(deliveries)('$id', (entry) => {
    it.each([
      { easy: false, luck: 1 / 2 },
      { easy: true, luck: 2 / 3 },
    ])('can be won and lost, and luck alone is not enough: easy=$easy', ({ easy, luck }) => {
      const begin = createPacking({ easy, cargo: questPackingCargo(entry) });
      const loads = everyLoad(begin);
      const good = loads.filter((grade) => grade === 'good').length;
      expect(loads).toContain('low');
      expect(good).toBeGreaterThan(0);
      expect(good / loads.length).toBeLessThan(luck);

      // Hammering the drop key without looking must never win.
      let hammered = begin;
      for (let i = 0; i < 5; i += 1) hammered = dropPacking(hammered, 0);
      expect(gradeScore(PACKING_CONFIG, packingScore(hammered))).toBe('low');
    });

    it('opens at its real giver and pays its reward plus the bonus', () => {
      const context = setup(quests);
      const { session } = context;
      start(context, entry.seasonIds?.[0]);
      visit(context, entry.giver);
      expect(session.canPlayPackingMiniGame(entry.id)).toBe(true);
      const outcome = result(session, 'good', { placeId: entry.giver.id });
      expect(session.settlePackingMiniGame(entry.id, outcome)).toEqual(rewarded);
      const paid = entry.steps.map((step) => {
        if (step.type !== 'deliver') throw new Error(`Unexpected ${step.type} step`);
        visit(context, step.to);
        return handOver(context);
      });
      expect(paid.at(-1)).toBe(entry.rewardVnd + BONUS);
      expect(paid.slice(0, -1).every((money) => money === 0)).toBe(true);
    });
  });
});
