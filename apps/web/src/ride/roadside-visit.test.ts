import { describe, expect, it } from 'vitest';
import {
  defaultMotorbike,
  difficulties,
  economy,
  eventDefs,
  haGiangNetwork,
  haGiangPois,
  haGiangRoadsideEvents,
  haGiangRoute,
} from '@phuot/content';
import { CORN_CONFIG, initSteerRide, timeOfDay } from '@phuot/shared';
import type {
  AutopilotCommand,
  RideInput,
  RoadsideEventSpot,
  RoundOutcome,
  VisitRider,
} from '@phuot/shared';
import { en } from '../i18n/en';
import { vi } from '../i18n/vi';
import { RoadsideVisits } from './roadside-visit';
import { SimSession } from './sim-session';

const spot: RoadsideEventSpot = {
  id: 'road-1000',
  eventId: 'corn-seller',
  segmentId: 'road',
  distM: 1000,
  side: 1,
};
const rider: VisitRider = {
  segmentId: 'road',
  distM: 800,
  dir: 1,
  speedMps: 12,
  brakeMps2: 5,
  canStop: true,
};
const command = (patch: Partial<AutopilotCommand> = {}): AutopilotCommand => ({
  input: { throttle: 0.6, brake: 0, steer: 0 },
  targetSpeedMps: 10,
  arrived: null,
  waitingFor: null,
  ...patch,
});
const FRAME_S = 1 / 60;

/** The keys as RideKeyboard smooths them, frame by frame. */
function keyboard(visits: RoadsideVisits) {
  const input: RideInput = { throttle: 0, brake: 0, steer: 0 };
  return (seconds: number, { gas = false, brake = false }) => {
    for (let t = 0; t < seconds; t += FRAME_S) {
      input.throttle += (Number(gas) - input.throttle) * -Math.expm1(-10 * FRAME_S);
      input.brake += (Number(brake) - input.brake) * -Math.expm1(-18 * FRAME_S);
      visits.feelGas(input.throttle);
    }
    return { ...input };
  };
}
function onTheWay() {
  const visits = new RoadsideVisits();
  const hold = keyboard(visits);
  const press = () => {
    visits.look([spot], rider);
    return visits.press(true);
  };
  return { visits, hold, press };
}

describe('gas and brake on the way to a place', () => {
  it('gas pressed only just before the button may still be rising', () => {
    const { visits, hold, press } = onTheWay();
    hold(0.03, { gas: true });
    press();
    hold(2, { gas: true });
    expect(visits.target).toBe(spot);
  });

  it('changing from gas to brake is no new gas, though the gas is still fading out', () => {
    const { visits, hold, press } = onTheWay();
    hold(2, { gas: true });
    press();
    hold(0.05, {});
    hold(0.5, { brake: true });
    expect(visits.target).toBe(spot);
    // Gas with the brake still down is one.
    hold(0.05, { gas: true, brake: true });
    expect(visits.target).toBeUndefined();
  });

  it('a quick second press of the gas counts before the first has faded', () => {
    const { visits, hold, press } = onTheWay();
    hold(2, { gas: true });
    press();
    hold(0.05, {});
    hold(0.05, { gas: true });
    expect(visits.target).toBeUndefined();
  });

  it('the bike sets off again soon after the brake is let go', () => {
    const { visits, hold, press } = onTheWay();
    press();
    expect(visits.ride(command(), hold(1, { brake: true })).throttle).toBeLessThan(0.01);
    expect(visits.ride(command(), hold(0.3, {})).throttle).toBeGreaterThan(0.55);
  });

  it('ends where the road does', () => {
    const { visits, press } = onTheWay();
    press();
    visits.ride(command({ arrived: { kind: 'deadEnd' } }), { throttle: 0, brake: 0, steer: 0 });
    expect(visits.target).toBeUndefined();
    expect(visits.arrival).toBeUndefined();
  });

  it.each([
    ['on another road', { segmentId: 'branch' }],
    ['too far past the place', { distM: 1041 }],
    ['without fuel or on the back seat', { canStop: false }],
  ])('ends %s', (_, patch) => {
    const { visits, press } = onTheWay();
    press();
    visits.check(rider);
    visits.check({ ...rider, distM: 1039 });
    expect(visits.target).toBe(spot);
    visits.check({ ...rider, ...patch });
    expect(visits.target).toBeUndefined();
  });
});

describe('grilling the corn oneself', () => {
  const stall: RoadsideEventSpot = { ...spot, segmentId: haGiangRoute.id };
  function atStall() {
    const session = new SimSession(
      defaultMotorbike,
      difficulties,
      new URLSearchParams('seed=1&weather=clear'),
      initSteerRide(haGiangNetwork, {
        segmentId: stall.segmentId,
        distM: stall.distM,
        dir: 1,
        lateralM: 1.4,
        speedMps: 0,
        leanRad: 0,
        odometerM: 0,
      }),
      { economy, haGiangPois, network: haGiangNetwork, roadsideEvents: () => [stall] },
      haGiangRoute,
      { write: () => true },
    );
    session.visitEvent();
    return session;
  }

  it.each(['result', 'skipped'] as const)(
    'buys it as well, so the stall is used up (%s)',
    (type) => {
      const session = atStall();
      const outcome: RoundOutcome =
        type === 'skipped'
          ? { type, gameId: CORN_CONFIG.gameId }
          : {
              type,
              gameId: CORN_CONFIG.gameId,
              placeId: session.cornMiniGamePlaceId!,
              day: timeOfDay(session.state.clockMin).day,
              grade: 'good',
            };
      expect(session.settleCornMiniGame(outcome).status).toBe('success');
      expect(session.toSave().usedEventSpotIds).toEqual([stall.id]);
      session.visitEvent();
      expect(session.event).toBeUndefined();
    },
  );

  it('one that does not count leaves the stall alone', () => {
    const session = atStall();
    const wrong: RoundOutcome = { type: 'skipped', gameId: 'another-game' };
    expect(session.settleCornMiniGame(wrong).status).toBe('unavailable');
    expect(session.event?.id).toBe('corn-seller');
    expect(session.toSave().usedEventSpotIds).toBeUndefined();
  });
});

describe('names of the places', () => {
  it('every event beside the road has one in both languages', () => {
    const ids = eventDefs.filter(({ roadside }) => roadside).map(({ id }) => id);
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids)
      for (const messages of [vi, en])
        expect(messages[`event.${id}.place` as keyof typeof vi], id).toBeTruthy();
    const waiting = haGiangRoadsideEvents({ seed: 1, seasonId: 'hoa-dao', difficultyId: 'phuot' });
    for (const { eventId } of waiting) expect(ids).toContain(eventId);
  });
});
