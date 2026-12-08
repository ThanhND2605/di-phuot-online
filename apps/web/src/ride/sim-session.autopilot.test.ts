import { afterEach, expect, it, vi } from 'vitest';
import {
  cutscenes,
  defaultMotorbike,
  difficulties,
  economy,
  haGiangNetwork,
  haGiangPois,
  haGiangRoute,
  haGiangTrip,
  laneAssist,
} from '@phuot/content';
import {
  AUTOPILOT_STOP_WINDOW_M,
  initSteerRide,
  RIDE_ROAD_HALF_WIDTH_M,
  routeFrameAt,
  STEER_SHOULDER_M,
  stepSteerRide,
  type DifficultyId,
  type RideInput,
  type RoadNetwork,
  type Route,
  type SteerRideContext,
} from '@phuot/shared';
import { useGameStore } from '../state/game-store';
import { RideKeyboard } from './input';
import { SimSession } from './sim-session';

// Only the DOM event surface is fake; keyboard handling and physics are real.
class ElementStub extends EventTarget {
  tagName = 'DIV';
  isContentEditable = false;
  hidden = false;
}
const keyboards: RideKeyboard[] = [];
function keyboard() {
  const windowStub = new EventTarget();
  const documentStub = new ElementStub();
  vi.stubGlobal('window', windowStub);
  vi.stubGlobal('document', documentStub);
  vi.stubGlobal('HTMLElement', ElementStub);
  const input = new RideKeyboard();
  keyboards.push(input);
  function key(
    code: string,
    options: { up?: boolean; repeat?: boolean; target?: ElementStub } = {},
  ) {
    const event = new Event(options.up ? 'keyup' : 'keydown', { cancelable: true });
    Object.defineProperties(event, {
      code: { value: code },
      repeat: { value: options.repeat ?? false },
      target: { value: options.target ?? windowStub },
    });
    windowStub.dispatchEvent(event);
    return event;
  }
  return { input, key };
}

const route: Route = {
  schemaVersion: 1,
  id: 'flat',
  name: 'Flat road',
  generatedAt: '2026-01-01T00:00:00Z',
  attribution: ['fixture'],
  origin: { lat: 0, lon: 0 },
  lengthM: 10_000,
  points: [0, 10_000].map((distM) => ({ distM, x: distM, y: 0, elevM: 100, lat: 0, lon: 0 })),
  stops: [{ id: 'rest', name: 'Rest', kind: 'rest', distM: 1000, lat: 0, lon: 0, offsetM: 0 }],
};
const network: RoadNetwork = { ...route, segments: [route], junctions: [] };
const idle: RideInput = { throttle: 0, brake: 0, steer: 0 };
function setup(difficulty: DifficultyId = 'phuot', distM = 500, lateralM = 0, dir: 1 | -1 = 1) {
  let ride = initSteerRide(network, {
    segmentId: route.id,
    distM,
    dir,
    lateralM,
    speedMps: 0,
    leanRad: 0,
    odometerM: 0,
  });
  const session = new SimSession(
    defaultMotorbike,
    difficulties,
    new URLSearchParams(`difficulty=${difficulty}&weather=clear&seed=1`),
    ride,
    { economy, haGiangPois: { ...haGiangPois, pois: [] }, network, cutscenes },
    route,
    { write: () => true },
  );
  const ctx: SteerRideContext = {
    network,
    params: session.params,
    roadHalfWidthM: RIDE_ROAD_HALF_WIDTH_M,
    dtS: 0.05,
    assist: laneAssist[difficulty],
    gradeAt: (road, at) => routeFrameAt(road.points, at).grade,
    curvatureAt: (road, at) => routeFrameAt(road.points, at).curvaturePerM,
    offRoad: { groundElevM: () => 100 },
  };
  function tick(input: RideInput = idle) {
    ctx.params = session.params;
    const command = session.steering(input);
    const result = stepSteerRide(ride, command, ctx);
    // World passes the keyboard brake; the adapter accounts for its own pedal.
    session.commit(ride, result.state, ctx.dtS, 0, input.brake);
    ride = result.state;
    return result;
  }
  function move(patch: Partial<typeof ride>) {
    const next = { ...ride, ...patch };
    session.commit(ride, next, ctx.dtS, 0, 0);
    ride = next;
  }
  return {
    session,
    tick,
    move,
    get ride() {
      return ride;
    },
  };
}
function snapshot() {
  const state = useGameStore.getState();
  if (state === null) throw new Error('Missing game snapshot');
  return state;
}
afterEach(() => {
  for (const input of keyboards.splice(0)) input.dispose();
  useGameStore.setState(null, true);
  vi.unstubAllGlobals();
});

it.each(['phuot', 'relaxed'] as const)('L accelerates and advances %s without W', (difficulty) => {
  const game = setup(difficulty);
  const { input, key } = keyboard();
  key('KeyL');
  expect(snapshot().autopilotOn).toBe(true);
  for (let i = 0; i < 80; i++) game.tick(input.update(0.05));
  expect(game.ride.speedMps).toBeGreaterThan(1);
  expect(game.ride.distM).toBeGreaterThan(500);
  key('KeyL');
  expect(snapshot()).toMatchObject({ autopilotOn: false, autopilotOffReason: 'user' });
});

it('real difficulty emits the unavailable notice without enabling', () => {
  const game = setup('real');
  const { key } = keyboard();
  key('KeyL');
  expect(snapshot()).toMatchObject({ autopilotOn: false, autopilotNotice: 'unavailableReal' });
  expect(game.tick().state.speedMps).toBe(0);
});

it.each(['KeyW', 'KeyS', 'ArrowUp', 'ArrowDown'])(
  '%s immediately disables with pedal reason',
  (code) => {
    setup();
    const { key } = keyboard();
    key('KeyL');
    key(code);
    expect(snapshot()).toMatchObject({ autopilotOn: false, autopilotOffReason: 'pedal' });
  },
);

it.each(['KeyA', 'KeyD'])('%s overrides steering and release holds the new lane', (code) => {
  const game = setup();
  const { input, key } = keyboard();
  key('KeyL');
  for (let i = 0; i < 40; i++) game.tick(input.update(0.05));
  key(code);
  for (let i = 0; i < 5; i++) game.tick(input.update(0.05));
  expect(game.session.autopilotOn).toBe(true);
  const lane = game.ride.lateralM;
  expect(Math.abs(lane)).toBeGreaterThan(0.01);
  key(code, { up: true });
  game.tick(input.update(0.05));
  expect(game.session).toHaveProperty('laneOffsetM', lane);
  for (let i = 0; i < 80; i++) game.tick(input.update(0.05));
  expect(game.session.autopilotOn).toBe(true);
  expect(game.ride.lateralM).toBeCloseTo(lane, 1);
});

it.each([1, -1] as const)('captures and clamps right-of-travel lane in direction %s', (dir) => {
  const game = setup('phuot', 500, RIDE_ROAD_HALF_WIDTH_M, dir);
  game.session.toggleAutopilot();
  expect(game.session).toHaveProperty('laneOffsetM', RIDE_ROAD_HALF_WIDTH_M - 0.6);
});

it('brakes at a stop, publishes its id, then L resumes beyond the skipped stop', () => {
  const game = setup();
  const { input, key } = keyboard();
  key('KeyL');
  for (let i = 0; i < 2000 && game.session.autopilotOn; i++) game.tick(input.update(0.05));
  expect(snapshot()).toMatchObject({
    autopilotOn: false,
    autopilotOffReason: 'stop',
    autopilotNotice: { kind: 'arrivedStop', stopId: 'rest' },
  });
  expect(game.ride.speedMps).toBeLessThan(0.5);
  expect(Math.abs(game.ride.distM - 1000)).toBeLessThanOrEqual(40);
  key('KeyL');
  for (let i = 0; i < 160; i++) game.tick(input.update(0.05));
  expect(game.ride.distM).toBeGreaterThan(1100);
  expect(snapshot()).toMatchObject({ autopilotOn: true, autopilotNotice: null });
});

it('enabling inside the existing stop radius skips that stop immediately', () => {
  const game = setup('phuot', 1000);
  game.session.toggleAutopilot();
  for (let i = 0; i < 160; i++) game.tick();
  expect(game.ride.distM).toBeGreaterThan(1100);
  expect(game.session.autopilotOn).toBe(true);
});

it('dead end switches off after braking', () => {
  // Use a reverse-facing dead end to avoid the legacy forward finish guard.
  const reverse = setup('phuot', 200, 0, -1);
  reverse.session.toggleAutopilot();
  for (let i = 0; i < 1500 && reverse.session.autopilotOn; i++) reverse.tick();
  expect(snapshot()).toMatchObject({ autopilotOn: false, autopilotOffReason: 'deadEnd' });
  expect(reverse.ride.speedMps).toBeLessThan(0.5);
});

it.each(['crash', 'cliff', 'rescue'] as const)('%s switches off with crash reason', (kind) => {
  const game = setup();
  game.session.toggleAutopilot();
  if (kind === 'crash') expect(game.session.crash(20)).toBe(true);
  else game.session.cliffFall({ minutes: 10, priceVnd: kind === 'rescue' ? 0 : 100_000 });
  expect(snapshot()).toMatchObject({ autopilotOn: false, autopilotOffReason: 'crash' });
});

it('fuel exhaustion switches off even before the next publication interval', () => {
  const game = setup();
  game.session.toggleAutopilot();
  game.session.state.fuelL = 0;
  game.tick();
  expect(snapshot()).toMatchObject({ autopilotOn: false, autopilotOffReason: 'fuel' });
});

it('starting a cutscene switches off', () => {
  const game = setup();
  game.session.toggleAutopilot();
  expect(game.session.playCutscene('ngo-nuong')).toBe(true);
  expect(snapshot()).toMatchObject({ autopilotOn: false, autopilotOffReason: 'cutscene' });
});

it('opening a stop menu switches off', () => {
  const game = setup('phuot', 1000);
  game.session.toggleAutopilot();
  const stop = route.stops[0];
  if (stop === undefined) throw new Error('Missing rest stop');
  game.session.openMenu(stop);
  expect(snapshot()).toMatchObject({ autopilotOn: false, autopilotOffReason: 'menu' });
});

it('the Meo Vac choice disables with tripPrompt reason', () => {
  const ride = initSteerRide(haGiangNetwork, {
    segmentId: haGiangTrip.mainSegmentId,
    distM: haGiangRoute.lengthM - 50,
    dir: 1,
    odometerM: 0,
    lateralM: 0,
    speedMps: 1,
    leanRad: 0,
  });
  const session = new SimSession(
    defaultMotorbike,
    difficulties,
    new URLSearchParams('seed=1&weather=clear'),
    ride,
    { economy, haGiangPois, network: haGiangNetwork, trip: haGiangTrip },
    haGiangRoute,
  );
  session.toggleAutopilot();
  session.commit(ride, { ...ride, distM: haGiangRoute.lengthM }, 0.05, 0, 0);
  expect(session.busChoice).toBe(true);
  expect(snapshot()).toMatchObject({ autopilotOn: false, autopilotOffReason: 'tripPrompt' });
});

it('offroad switches off while the shoulder remains permitted', () => {
  const game = setup();
  game.session.toggleAutopilot();
  game.move({ lateralM: RIDE_ROAD_HALF_WIDTH_M + STEER_SHOULDER_M });
  expect(game.session.autopilotOn).toBe(true);
  game.move({ lateralM: RIDE_ROAD_HALF_WIDTH_M + STEER_SHOULDER_M + 0.01 });
  expect(snapshot()).toMatchObject({ autopilotOn: false, autopilotOffReason: 'offroad' });
});

it.each(['backpack', 'photo'] as const)(
  '%s pauses and disables; L is ignored while paused',
  (mode) => {
    const game = setup();
    const { key } = keyboard();
    key('KeyL');
    if (mode === 'backpack') game.session.toggleBackpack();
    else game.session.enterPhoto();
    expect(snapshot()).toMatchObject({ autopilotOn: false, autopilotOffReason: 'paused' });
    key('KeyL');
    expect(game.session.autopilotOn).toBe(false);
  },
);

it('finishing disables with finished reason', () => {
  const game = setup('phuot', route.lengthM - 50);
  game.session.toggleAutopilot();
  game.move({ distM: route.lengthM });
  expect(game.session.finished).toBe(true);
  expect(snapshot()).toMatchObject({ autopilotOn: false, autopilotOffReason: 'finished' });
});

it('save contains no autopilot state and a resumed session starts off with a fresh skip set', () => {
  const game = setup('phuot', 1000);
  game.session.toggleAutopilot();
  const save = { ...game.session.toSave(42), tripId: 'saved-trip' };
  expect(JSON.stringify(save)).not.toMatch(/autopilot|laneOffset|skipStop/);
  const ride = initSteerRide(network, game.ride);
  const resumed = new SimSession(
    defaultMotorbike,
    difficulties,
    new URLSearchParams(),
    ride,
    { economy, haGiangPois: { ...haGiangPois, pois: [] }, network },
    route,
  );
  expect(resumed.resume(save)).toBe('success');
  expect(snapshot()).toMatchObject({
    autopilotOn: false,
    autopilotNotice: null,
    autopilotOffReason: null,
  });
  expect(resumed).toHaveProperty('skipStopIds', new Set());
});

it('ignores repeated L and L while typing in editable elements', () => {
  setup();
  const { key } = keyboard();
  key('KeyL', { repeat: true });
  expect(snapshot().autopilotOn).toBe(false);
  for (const tagName of ['INPUT', 'TEXTAREA', 'SELECT', 'DIV']) {
    const target = new ElementStub();
    target.tagName = tagName;
    target.isContentEditable = tagName === 'DIV';
    key('KeyL', { target });
    expect(snapshot().autopilotOn).toBe(false);
  }
  key('KeyL');
  key('KeyL', { repeat: true });
  expect(snapshot().autopilotOn).toBe(true);
});

it('calling roadside rescue disables before refuelling', () => {
  const game = setup();
  game.session.toggleAutopilot();
  game.session.state.fuelL = 0;
  expect(game.session.callRescue()).toBe('success');
  expect(snapshot()).toMatchObject({ autopilotOn: false, autopilotOffReason: 'crash' });
});

it('manual steering can leave the road and the resulting offroad surface disables autopilot', () => {
  const game = setup();
  const { input, key } = keyboard();
  key('KeyL');
  for (let i = 0; i < 40; i++) game.tick(input.update(0.05));
  key('KeyD');
  let surface: ReturnType<typeof stepSteerRide>['surface'] = 'road';
  for (let i = 0; i < 200 && game.session.autopilotOn; i++) {
    surface = game.tick(input.update(0.05)).surface;
  }
  expect(surface).toBe('offroad');
  expect(snapshot()).toMatchObject({ autopilotOn: false, autopilotOffReason: 'offroad' });
});

it('stops at the real Meo Vac landmark and opens the trip prompt on first arrival', () => {
  let ride = initSteerRide(haGiangNetwork, {
    segmentId: haGiangTrip.mainSegmentId,
    distM: haGiangRoute.lengthM - 300,
    dir: 1,
    odometerM: 0,
    lateralM: 0,
    speedMps: 0,
    leanRad: 0,
  });
  const session = new SimSession(
    defaultMotorbike,
    difficulties,
    new URLSearchParams('seed=1&weather=clear'),
    ride,
    { economy, haGiangPois, network: haGiangNetwork, trip: haGiangTrip },
    haGiangRoute,
  );
  const ctx: SteerRideContext = {
    network: haGiangNetwork,
    params: session.params,
    dtS: 0.05,
    assist: laneAssist.phuot,
    roadHalfWidthM: RIDE_ROAD_HALF_WIDTH_M,
    gradeAt: (road, at) => routeFrameAt(road.points, at).grade,
    curvatureAt: (road, at) => routeFrameAt(road.points, at).curvaturePerM,
    offRoad: { groundElevM: () => 100 },
  };
  const { key } = keyboard();
  function drive() {
    for (let i = 0; i < 2000 && session.autopilotOn; i++) {
      ctx.params = session.params;
      const input = session.steering(idle);
      const next = stepSteerRide(ride, input, ctx).state;
      session.commit(ride, next, ctx.dtS, 0, 0);
      ride = next;
    }
  }
  key('KeyL');
  drive();
  expect(snapshot()).toMatchObject({
    autopilotOn: false,
    autopilotOffReason: 'tripPrompt',
    autopilotNotice: null,
  });
  expect(session.busChoice).toBe(true);
  expect(snapshot()).toMatchObject({ autopilotOn: false, autopilotOffReason: 'tripPrompt' });
});

it('a resumed group ride can use autopilot with only local simulation state', () => {
  const source = setup();
  const save = { ...source.session.toSave(42), tripId: 'group-trip' };
  const ride = initSteerRide(network, source.ride);
  const session = new SimSession(
    defaultMotorbike,
    difficulties,
    new URLSearchParams(),
    ride,
    { economy, haGiangPois: { ...haGiangPois, pois: [] }, network },
    route,
  );
  expect(
    session.resumeGroup(
      {
        code: 'ABC234',
        hostId: '6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b',
        difficultyId: 'phuot',
        seed: save.seed,
        seasonId: save.seasonId,
        status: 'riding',
      },
      save,
    ),
  ).toBe('success');
  session.toggleAutopilot();
  expect(session.steering(idle).throttle).toBeGreaterThan(0);
  expect(snapshot()).toMatchObject({ autopilotOn: true, autopilotNotice: null });
  expect(session.group?.code).toBe('ABC234');
});

// Use the shipped route frames, grade, lane assistance and physics on every tick.
function realRoad(stopId: string, dir: 1 | -1 = 1, withTrip = false) {
  const foundStop = haGiangRoute.stops.find((entry) => entry.id === stopId);
  if (foundStop === undefined) throw new Error(`Missing real stop ${stopId}`);
  const stop = foundStop;
  let ride = initSteerRide(haGiangNetwork, {
    segmentId: haGiangTrip.mainSegmentId,
    distM: Math.min(haGiangRoute.lengthM, stop.distM - dir * 150),
    dir,
    odometerM: 0,
    lateralM: 0,
    speedMps: 0,
    leanRad: 0,
  });
  const session = new SimSession(
    defaultMotorbike,
    difficulties,
    new URLSearchParams('seed=1&weather=clear'),
    ride,
    { economy, haGiangPois, network: haGiangNetwork, ...(withTrip ? { trip: haGiangTrip } : {}) },
    haGiangRoute,
    { write: () => true },
  );
  const ctx: SteerRideContext = {
    network: haGiangNetwork,
    params: session.params,
    dtS: 0.05,
    assist: laneAssist.phuot,
    roadHalfWidthM: RIDE_ROAD_HALF_WIDTH_M,
    gradeAt: (road, at) => routeFrameAt(road.points, at).grade,
    curvatureAt: (road, at) => routeFrameAt(road.points, at).curvaturePerM,
    offRoad: { groundElevM: () => 100 },
  };
  function tick(input: RideInput = idle) {
    ctx.params = session.params;
    const command = { ...session.steering(input) };
    const next = stepSteerRide(ride, command, ctx).state;
    const road = haGiangNetwork.segments.find((entry) => entry.id === ride.segmentId);
    if (road === undefined) throw new Error('Missing ride segment');
    session.commit(ride, next, ctx.dtS, ctx.gradeAt(road, ride.distM) * ride.dir, input.brake);
    ride = next;
    return command;
  }
  function arrive() {
    session.toggleAutopilot();
    for (let i = 0; i < 2000 && session.autopilotOn; i++) tick();
    expect(session.autopilotOn).toBe(false);
    expect(Math.abs(ride.distM - stop.distM)).toBeLessThanOrEqual(AUTOPILOT_STOP_WINDOW_M);
    expect(ride.speedMps).toBeLessThan(0.5);
  }
  function move(distM: number, dir: 1 | -1 = 1) {
    const next = initSteerRide(haGiangNetwork, { ...ride, distM, dir, speedMps: 0 });
    session.commit(ride, next, ctx.dtS, 0, 0);
    ride = next;
  }
  return {
    session,
    tick,
    arrive,
    move,
    stop,
    get ride() {
      return ride;
    },
  };
}

it.each([1, -1] as const)(
  'holds the brakes for ten seconds on real Tham Ma slope dir %s',
  (dir) => {
    const game = realRoad('doc-tham-ma', dir);
    game.arrive();
    expect(snapshot().autopilotOffReason).toBe('stop');
    expect(Math.abs(routeFrameAt(haGiangRoute.points, game.ride.distM).grade)).toBeGreaterThan(
      0.01,
    );
    const at = game.ride.distM;
    for (let i = 0; i < 200; i++) {
      const command = game.tick({ ...idle, steer: i % 2 === 0 ? 1 : -1 });
      expect(command).toMatchObject({ throttle: 0, brake: 1 });
      expect(Math.abs(game.ride.distM - at)).toBeLessThanOrEqual(0.5);
    }
    expect(game.ride.speedMps).toBe(0);
  },
);

it.each(['KeyW', 'KeyS', 'KeyL'])('%s releases the arrival brake on a real slope', (code) => {
  const game = realRoad('doc-tham-ma', -1);
  game.arrive();
  const { input, key } = keyboard();
  expect(game.tick()).toMatchObject({ throttle: 0, brake: 1 });
  key(code);
  if (code === 'KeyL') {
    expect(game.session.autopilotOn).toBe(true);
    for (let i = 0; i < 160; i++) game.tick(input.update(0.05));
    expect(game.ride.distM).toBeLessThan(game.stop.distM - AUTOPILOT_STOP_WINDOW_M);
  } else {
    key(code, { up: true });
    expect(game.tick(input.update(0.05))).toMatchObject({ throttle: 0, brake: 0 });
  }
});

it.each([false, true])(
  'enabling 150 m before a stop still stops there (reenable=%s)',
  (reenable) => {
    const game = setup('phuot', 850);
    game.session.toggleAutopilot();
    if (reenable) {
      game.session.toggleAutopilot();
      game.session.toggleAutopilot();
    }
    for (let i = 0; i < 2000 && game.session.autopilotOn; i++) game.tick();
    expect(snapshot()).toMatchObject({
      autopilotOffReason: 'stop',
      autopilotNotice: { kind: 'arrivedStop', stopId: 'rest' },
    });
    expect(Math.abs(game.ride.distM - 1000)).toBeLessThanOrEqual(AUTOPILOT_STOP_WINDOW_M);
  },
);

it('manually braking at a stop then L continues past it', () => {
  const game = setup('phuot', 995);
  for (let i = 0; i < 20; i++) game.tick({ ...idle, brake: 1 });
  expect(game.ride.speedMps).toBe(0);
  game.session.toggleAutopilot();
  for (let i = 0; i < 160; i++) game.tick();
  expect(game.ride.distM).toBeGreaterThan(1100);
  expect(game.session.autopilotOn).toBe(true);
});

it.each(['bus', 'continue'] as const)(
  'answers %s at the first autopilot Meo Vac arrival',
  (choice) => {
    const game = realRoad('meo-vac', 1, true);
    game.arrive();
    expect(game.session.busChoice).toBe(true);
    expect(snapshot()).toMatchObject({ autopilotOffReason: 'tripPrompt', autopilotNotice: null });
    if (choice === 'bus') {
      game.session.chooseBus();
      expect(game.session.busChoice).toBe(false);
      expect(game.session.finished).toBe(true);
      expect(game.session.stats).toMatchObject({ finished: true, finishKind: 'bus' });
    } else {
      game.session.chooseContinue();
      expect(game.session.paused).toBe(false);
      for (let i = 0; i < 20; i++) game.tick();
      expect(game.session.busChoice).toBe(false);
      game.session.toggleAutopilot();
      for (let i = 0; i < 500 && game.ride.segmentId !== haGiangTrip.loopSegmentId; i++)
        game.tick();
      expect(game.ride.segmentId).toBe(haGiangTrip.loopSegmentId);
      expect(game.session.busChoice).toBe(false);
      expect(game.session.loopVisited).toBe(true);
      expect(game.session.finished).toBe(false);
    }
  },
);

it('reverse Meo Vac arrival remains an ordinary stop', () => {
  const game = realRoad('meo-vac', -1, true);
  game.arrive();
  expect(game.session.busChoice).toBe(false);
  expect(snapshot()).toMatchObject({
    autopilotOffReason: 'stop',
    autopilotNotice: { kind: 'arrivedStop', stopId: 'meo-vac' },
  });
});

it('keeps holding the brake after a dead end until a manual pedal', () => {
  const game = setup('phuot', 200, 0, -1);
  game.session.toggleAutopilot();
  for (let i = 0; i < 1500 && game.session.autopilotOn; i++) game.tick();
  expect(snapshot().autopilotOffReason).toBe('deadEnd');
  const at = game.ride.distM;
  for (let i = 0; i < 200; i++) {
    game.tick();
    expect(game.session.steering(idle).brake).toBe(1);
    expect(Math.abs(game.ride.distM - at)).toBeLessThanOrEqual(0.5);
  }
  expect(game.session.steering({ ...idle, throttle: 1 })).toMatchObject({ throttle: 1, brake: 0 });
});

it('Meo Vac remains an ordinary stop after answering the manual trip prompt', () => {
  const game = realRoad('meo-vac', 1, true);
  game.move(haGiangRoute.lengthM);
  expect(game.session.busChoice).toBe(true);
  game.session.chooseContinue();
  game.move(game.stop.distM - 60);
  game.arrive();
  expect(game.session.busChoice).toBe(false);
  expect(snapshot()).toMatchObject({
    autopilotOffReason: 'stop',
    autopilotNotice: { kind: 'arrivedStop', stopId: 'meo-vac' },
  });
});

it.each(['crash', 'rescue', 'fuelRescue', 'finish'] as const)(
  'clears arrival braking on %s',
  (reset) => {
    const game = setup('phuot', 850);
    game.session.toggleAutopilot();
    for (let i = 0; i < 2000 && game.session.autopilotOn; i++) game.tick();
    expect(game.session.steering(idle).brake).toBe(1);
    if (reset === 'crash') {
      expect(game.session.crash(20)).toBe(true);
      game.session.endCrash();
    } else if (reset === 'rescue') {
      game.session.cliffFall({ minutes: 10, priceVnd: 0 });
      game.session.endRescue();
    } else if (reset === 'fuelRescue') {
      game.session.state.fuelL = 0;
      expect(game.session.callRescue()).toBe('success');
    } else {
      game.move({ distM: route.lengthM });
      expect(game.session.finished).toBe(true);
    }
    expect(game.session.steering(idle)).toMatchObject({ throttle: 0, brake: 0 });
  },
);

it('enabling while still moving inside the arrival window does not skip an unvisited stop', () => {
  const game = setup('phuot', 975);
  game.move({ speedMps: 2 });
  game.session.toggleAutopilot();
  for (let i = 0; i < 200 && game.session.autopilotOn; i++) game.tick();
  expect(snapshot()).toMatchObject({
    autopilotOn: false,
    autopilotOffReason: 'stop',
    autopilotNotice: { kind: 'arrivedStop', stopId: 'rest' },
  });
  expect(game.ride.speedMps).toBeLessThan(0.5);
  expect(Math.abs(game.ride.distM - 1000)).toBeLessThanOrEqual(AUTOPILOT_STOP_WINDOW_M);
});
