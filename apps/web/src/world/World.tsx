import { EMPTY_KEEPSAKES } from '../ride/keepsake-models';
import { useKeepsakeStore } from '../state/keepsake-store';
import { getDuoClient } from '../net/duo-client';
import { getHornClient, getRoomStore, getTandemStore } from '../net/room-client';
import { hornDistanceTo } from '../net/horn-distance';
import { hornRideEnabled } from '../ride/horn-input';
import { TandemRuntime } from '../net/tandem-runtime';
import { useCharacterStore } from '../state/character-store';
import { haGiangRoadside, seasonById } from '@phuot/content';
import { FlowerLayer } from './FlowerLayer';
import { LifeLayer } from './LifeLayer';
import { QuestPeopleLayer } from './QuestPeopleLayer';
import { RoadsideSceneLayer } from './RoadsideSceneLayer';
import { RoadsideLayer } from './RoadsideLayer';
import { TrafficLayer } from './TrafficLayer';
import type { ActiveVehicle } from './TrafficLayer';
import { ContactWatch, resolveHit } from './vehicle-contact';
import { getWaveClient } from '../ride/wave-client';
import { CutsceneStage } from '../cutscene/CutsceneStage';
import type { GroupRideSync } from '../net/group-ride-sync';
import type { PhotoSession } from '../net/group-photo';
import { currentGroupPhoto, getGroupPhoto, getGroupRideSync } from '../net/room-client';
import { RemoteRiders, friendLook } from './RemoteRiders';
import { SkyWeather } from './SkyWeather';
import type { RefObject } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  autopilotSurroundings,
  frameSteps,
  createLocalProjection,
  placePoiBuildings,
  createGuardRailLookup,
  ReadinessFrontier,
  routeFrameAt,
  directedSampleAt,
  advance,
  preferSameSegment,
  sampleRouteAt,
  initSteerRide,
  projectOntoPolyline,
  sweepObstacles,
  stepSteerRide,
  tripProgressM,
  rescueToRoad,
  startRide,
  OFFROAD_MAX_M,
  standUpSpot,
  STEER_SHOULDER_M,
  VEHICLE_KINDS,
} from '@phuot/shared';
import type {
  DifficultyId,
  DifficultyParams,
  HerdSpawn,
  MotorbikeParams,
  SteerRideContext,
  NetPos,
  NetworkSegment,
  SteerRideState,
  Route,
  RoadNetwork,
  RideMotion,
} from '@phuot/shared';
import type { Camera, Scene as ThreeScene } from 'three';
import { Quaternion, Vector3 } from 'three';
import { t } from '../i18n';
import { useGameStore } from '../state/game-store';
import { registerPhotoRenderer, requestGroupCapture } from '../photo/photo-service';
import { touchInput } from '../lib/touch-input';
import { RideKeyboard } from '../ride/input';
import { CRASH_RECOVERY_MS, RESCUE_SCREEN_MS, SimSession } from '../ride/sim-session';
import type { PassportSink } from '../ride/sim-session';
import { MiniMapProvider } from '../hud/MiniMap';
import { Hud, SimTelemetry } from '../hud/Hud';
import { crashPose } from '../ride/crash-animation';
import { RiderModel } from '../ride/RiderModel';
import { isBikeKind } from '../ride/bike-model';
import { PhotoCamera } from '../ride/PhotoCamera';
import { ChaseCamera } from '../ride/ChaseCamera';
import { LookInput } from '../ride/look-around';
import { loadWorld } from './loader';
import { RoadStreamer, TerrainStreamer } from './streamers';
import { SceneryLayer } from './SceneryLayer';
import { GuardRailLayer } from './GuardRailLayer';
import { WaterLayer } from './WaterLayer';
import { LandmarkLayer, placeLandmarks } from './LandmarkLayer';
import { PoiBuildingLayer, buildingExclusions } from './PoiBuildingLayer';
import { PoiMarkers } from './PoiMarkers';
import { FlyCamera } from './FlyCamera';
import type { WorldStats } from './FpsMeter';
import { RIDE_ROAD_HALF_WIDTH_M, TERRAIN_CARVE } from '@phuot/shared';
import { createGroundSampler } from './ground-sampler';
import { RenderScale, RenderYield, THROTTLE_WAIT_MS, YIELD_WAIT_MS } from './render-pace';
import type { SceneryPace } from './SceneryLayer';
import { shouldThrottleRender } from './render-throttle';
import { WorldAudio } from '../audio/world-audio';
import { buildSoundScene } from '../audio/sound-scene';
import { passportSoundSink } from '../audio/passport-sound';
import { usePassport } from '../passport/PassportProvider';
import { useTitleStore } from '../title/title-store';

const RIDER_ROAD_LIFT_M = 0.15;

type Stats = WorldStats & {
  friends: number;
  friendKm: string;
  friendActivities: string;
  friendSegments: string;
  friendPoses: string;
  friendLooks: string;
  friendKeepsakes: string;
  initialized: boolean;
  speedKmh: number;
  markers: number;
  poiBuildings: number;
  poiMarkersVisible: boolean;
  drawCalls: number;
  sceneryInstances: number;
  waterPieces: number;
  guardRails: number;
  obstacles: number;
  guardNear: number;
  landmarks: string;
  lookYawDeg: number;
  rideHeadingDeg: number;
  lifePeople: number;
  lifeAnimals: number;
  lifeWaving: number;
  lifeDodging: number;
  lifeGreeting: string;
  questPeople: number;
  scenePeople: number;
  herdPhase: string;
  traffic: number;
  trafficKinds: string;
  trafficNearestM: string;
  trafficFlashing: number;
};
type Data = Awaited<ReturnType<typeof loadWorld>> & {
  content: Pick<
    typeof import('@phuot/content'),
    | 'economy'
    | 'haGiangPois'
    | 'poiBuildingCatalog'
    | 'landmarks'
    | 'branchLandmarks'
    | 'stopLandmarks'
    | 'haGiangWater'
    | 'haGiangGuardRails'
    | 'photoOptions'
    | 'haGiangNetwork'
    | 'cliffRules'
    | 'laneAssist'
    | 'touchLaneAssist'
    | 'cutscenes'
    | 'mealCutscenes'
    | 'haGiangTrip'
    | 'haGiangRoadsideEvents'
  >;
  params: MotorbikeParams;
  difficulties: Record<DifficultyId, DifficultyParams>;
};

class RideSession {
  private soundThrottle = 0;
  private soundBrake = 0;
  private readonly crashFrame = crashPose('light', CRASH_RECOVERY_MS.light / 1000);
  headingRad = 0;
  readonly keyboard = new RideKeyboard();
  readonly model = new RiderModel(undefined, useCharacterStore.getState().look);
  // Subscribe once: preparation edits update the existing model without per-frame allocations.
  private readonly unsubscribeCharacter = useCharacterStore.subscribe((state, previous) => {
    if (state.look !== previous.look) this.model.setLook(state.look);
  });
  readonly chase: ChaseCamera;
  look: LookInput;
  readonly photoCamera: PhotoCamera;
  private photoActive = false;
  private cutsceneStage: CutsceneStage | undefined;
  private stagedCutscene: NonNullable<SimSession['cutscene']>['definition'] | undefined;
  private returningCamera = false;
  private returnPosition = new Vector3();
  private returnRotation = new Quaternion();
  private returnWeight = 0;
  private canvas: HTMLElement;
  private readonly scene: ThreeScene;
  private photoTarget: HTMLElement | null = null;
  private photoValues = new Map<string, string | number>();
  private photoVectors = new Map<string, Vector3>();

  private writePhotoValue(target: HTMLElement, key: string, value: string | number) {
    if (this.photoValues.get(key) === value) return;
    this.photoValues.set(key, value);
    target.dataset[key] = String(value);
  }

  private writePhotoVector(target: HTMLElement, key: string, value: Vector3) {
    const previous = this.photoVectors.get(key);
    if (previous?.equals(value)) return;
    if (previous) previous.copy(value);
    else this.photoVectors.set(key, value.clone());
    target.dataset[key] = `${value.x},${value.y},${value.z}`;
  }
  private photoKey = (event: KeyboardEvent) => {
    if (
      event.repeat ||
      (event.target instanceof HTMLElement &&
        (event.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName)))
    )
      return;
    if (this.sim.cutscene) return;
    if (event.code === 'KeyP') {
      event.preventDefault();
      if (this.sim.photo) this.sim.exitPhoto();
      else this.sim.enterPhoto();
      this.keyboard.release();
    } else if (event.code === 'Escape' && this.sim.photo) {
      event.preventDefault();
      this.sim.exitPhoto();
      this.keyboard.release();
    } else if (this.sim.photo) {
      const index = /^Digit[1-9]$/.test(event.code) ? Number(event.code.slice(5)) - 1 : -1;
      const pose = this.sim.content.photoOptions.poses[index];
      if (pose) this.sim.setPhotoPose(pose.id);
    }
  };
  state: SteerRideState;
  private readonly contacts = new ContactWatch();
  /** Where the ride of this frame began; undefined while the bike has only been put somewhere. */
  riddenFrom: { x: number; y: number } | undefined;
  private projectedSegment = '';
  private projectedDist = NaN;
  private projectedLateral = NaN;
  private projectedDir = 0;
  readonly sim: SimSession;
  readonly groupPhotoSession: PhotoSession;
  private tandemRuntime: TandemRuntime | undefined;
  private tandemSync: GroupRideSync | undefined;
  private passengerMotion: RideMotion | null = null;
  private tandemRestored = false;

  updateTandem() {
    const room = getRoomStore()?.getState();
    const sync =
      this.sim.group && room?.room?.code === this.sim.group.code ? getGroupRideSync() : undefined;
    if (sync !== this.tandemSync) {
      this.tandemRuntime?.detach();
      this.tandemRuntime = undefined;
      this.tandemSync = sync;
      const store = sync ? getTandemStore() : undefined;
      if (sync && store && room?.userId) {
        this.tandemRuntime = new TandemRuntime({
          me: room.userId,
          store,
          sync,
          sim: this.sim,
          now: Date.now,
        });
        this.tandemRuntime.attach();
      }
    }
    // resumeGroup loads after World mounts. Restore once after preparation ends,
    // keeping a fresh lobby pair intact when this trip has no saved tandem state.
    const saved = this.sim.restoredTandem;
    if (this.tandemRuntime && !this.sim.preparing && saved && !this.tandemRestored) {
      this.tandemRuntime.restoreTandem(saved, Date.now());
      this.tandemRestored = true;
    }
    this.passengerMotion = this.tandemRuntime?.frame() ?? null;
  }

  private saveOnPageHide = () => {
    this.sim.saveNow();
  };
  private saveOnHidden = () => {
    if (document.visibilityState === 'hidden') this.sim.saveNow();
  };
  private context: SteerRideContext;
  private cliffRules: Data['content']['cliffRules'];
  private laneAssist: Data['content']['laneAssist'];
  private readonly segments: Map<string, NetworkSegment>;
  private grade = 0;
  private guardRails: Data['content']['haGiangGuardRails'];
  surface: ReturnType<typeof stepSteerRide>['surface'] = 'road';
  hazard: ReturnType<typeof stepSteerRide>['hazard'] = null;
  impact: ReturnType<typeof stepSteerRide>['impact'] = null;
  private readonly sampler: ReturnType<typeof createGroundSampler>;
  private fallbackElevM = 0;
  private drawnElevM: number | undefined;
  private drawnLateralM = 0;
  private settlingGround = false;

  private smoothGroundElevation(elevM: number, grade: number) {
    const shoulder = this.context.roadHalfWidthM + 1.5;
    const lateral = Math.abs(this.state.lateralM);
    const previous = this.drawnLateralM;
    const crossed = lateral > shoulder !== previous > shoulder;
    const nearEdge =
      (lateral > shoulder && lateral < shoulder + 2) ||
      (previous > shoulder && previous < shoulder + 2);
    if (
      this.drawnElevM !== undefined &&
      (crossed || nearEdge || this.settlingGround) &&
      this.state.speedMps <= 25 / 3.6 &&
      Math.abs(grade) < 0.1
    ) {
      // Several simulation steps can share a slow render frame and skip the spatial blend entirely.
      const delta = elevM - this.drawnElevM;
      const limitM = 0.149;
      this.settlingGround = Math.abs(delta) > limitM;
      elevM = this.drawnElevM + Math.max(-limitM, Math.min(limitM, delta));
    } else this.settlingGround = false;
    this.drawnElevM = elevM;
    this.drawnLateralM = lateral;
    return elevM;
  }
  private readonly groundCameraPoints = [
    { x: 0, y: 0, elevM: 0, distM: 0 },
    { x: 0, y: 0, elevM: 0, distM: 0 },
  ];
  readonly groundElevM = (x: number, y: number) =>
    this.sampler.groundElevM(x, y, this.fallbackElevM);

  private groundGrade(state: SteerRideState) {
    return (
      this.groundElevM(state.x + Math.sin(state.headingRad), state.y + Math.cos(state.headingRad)) -
      this.groundElevM(state.x, state.y)
    );
  }

  constructor(
    route: Route,
    params: MotorbikeParams,
    difficulties: Data['difficulties'],
    content: Data['content'],
    canvas: HTMLElement,
    scene: ThreeScene,
    terrain: TerrainStreamer,
    obstacles: NonNullable<SteerRideContext['obstacles']>,
  ) {
    this.canvas = canvas;
    this.guardRails = content.haGiangGuardRails;
    this.scene = scene;
    this.sampler = createGroundSampler((key) => terrain.tiles.get(key), {
      polylines: content.haGiangNetwork.segments.map((segment) => segment.points),
      ...TERRAIN_CARVE,
    });
    this.laneAssist = touchInput() ? content.touchLaneAssist : content.laneAssist;
    this.cliffRules = content.cliffRules;
    this.photoCamera = new PhotoCamera(canvas);
    window.addEventListener('keydown', this.photoKey);
    this.segments = new Map(
      content.haGiangNetwork.segments.map((segment) => [segment.id, segment]),
    );
    this.look = new LookInput(canvas);
    this.chase = new ChaseCamera(params.maxSpeedMps);
    const query = new URLSearchParams(window.location.search);
    const segment = this.segments.get(query.get('segment') ?? '') ?? this.segments.get(route.id)!;
    const wall =
      query.get('wall') === '1'
        ? content.haGiangGuardRails.segments.find((entry) => entry.id === route.id)?.spans[0]
        : undefined;
    const startSegment = wall ? this.segments.get(route.id)! : segment;
    const km = wall ? (wall.fromM + wall.toM) / 2000 : Number(query.get('km') ?? 0);
    this.state = startRide(content.haGiangNetwork, {
      segmentId: startSegment.id,
      distM: km * 1000,
      dir: query.get('dir') === '-1' ? -1 : 1,
    });
    this.sim = new SimSession(
      params,
      difficulties,
      new URLSearchParams(window.location.search),
      this.state,
      {
        ...content,
        network: content.haGiangNetwork,
        trip: content.haGiangTrip,
        // The same list the scenes beside the road are drawn from.
        roadsideEvents: content.haGiangRoadsideEvents,
      },
      route,
    );
    this.sim.photoPoseLocked = () => currentGroupPhoto()?.poseLocked() ?? false;
    const sim = this.sim;
    // Keep live getters: photo and ride state are replaced as the session advances.
    this.groupPhotoSession = {
      get photo() {
        return sim.photo;
      },
      enterPhoto: () => sim.enterPhoto(),
      isBusy: () => {
        const game = useGameStore.getState();
        return Boolean(
          game &&
          (game.preparing || game.menu || game.event || game.backpack || game.session.finished),
        );
      },
      selfDistM: () => this.state.distM,
    };
    window.addEventListener('pagehide', this.saveOnPageHide);
    document.addEventListener('visibilitychange', this.saveOnHidden);
    this.context = {
      dtS: 0,
      assist: this.laneAssist[this.sim.difficulty.id],
      network: content.haGiangNetwork,
      gradeAt: (segment, distM) => routeFrameAt(segment.points, distM).grade,
      curvatureAt: (segment, distM) => routeFrameAt(segment.points, distM).curvaturePerM,
      roadHalfWidthM: RIDE_ROAD_HALF_WIDTH_M,
      params: this.sim.params,
      offRoad: { groundElevM: this.groundElevM },
      guardRail: createGuardRailLookup(content.haGiangGuardRails),
      obstacles,
    };
  }

  private rememberProjection() {
    this.projectedSegment = this.state.segmentId;
    this.projectedDist = this.state.distM;
    this.projectedLateral = this.state.lateralM;
    this.projectedDir = this.state.dir;
  }

  /** Everything around must not take this for a ride across the ground in between. */
  private putDown() {
    this.contacts.jump();
    this.riddenFrom = undefined;
    this.rememberProjection();
  }

  private syncPose() {
    // Save loading and fast travel mutate the simulation's shared ride object.
    if (
      this.projectedSegment !== this.state.segmentId ||
      this.projectedDist !== this.state.distM ||
      this.projectedLateral !== this.state.lateralM ||
      this.projectedDir !== this.state.dir
    ) {
      this.drawnElevM = undefined;
      this.settlingGround = false;
      Object.assign(this.state, initSteerRide(this.context.network, this.state));
      this.putDown();
    }
  }

  propose(dtS: number) {
    this.soundThrottle = this.soundBrake = 0;
    this.syncPose();
    if (this.sim.tandemRole === 'passenger') {
      // Pillion movement comes from the driver's interpolated track, never steering physics.
      this.context.dtS = dtS;
      this.keyboard.release();
      this.impact = null;
      this.hazard = null;
      const motion = this.passengerMotion;
      if (!motion) return this.state;
      const segmentId = motion.segmentId ?? this.state.segmentId;
      const dir = motion.dir ?? this.state.dir;
      const travelled =
        segmentId === this.state.segmentId ? Math.abs(motion.distM - this.state.distM) : 0;
      const next = initSteerRide(this.context.network, {
        ...this.state,
        segmentId,
        dir,
        distM: motion.distM,
        lateralM: motion.lateralM,
        speedMps: motion.speedMps,
        leanRad: motion.leanRad,
        odometerM: this.state.odometerM + travelled,
      });
      if (motion.x !== undefined && motion.y !== undefined) {
        next.x = motion.x;
        next.y = motion.y;
      }
      if (motion.headingRad !== undefined) next.headingRad = motion.headingRad;
      return next;
    }
    if (this.sim.paused) {
      this.impact = null;
      this.keyboard.release();
      return this.state;
    }
    const segment = this.segments.get(this.state.segmentId)!;
    const frame = routeFrameAt(segment.points, this.state.distM);
    this.context.dtS = dtS;
    this.fallbackElevM = sampleRouteAt(segment.points, this.state.distM).elevM;
    this.grade =
      Math.abs(this.state.lateralM) > this.context.roadHalfWidthM + 1.5
        ? this.groundGrade(this.state)
        : frame.grade * this.state.dir;
    this.context.params = this.sim.params;
    this.context.assist = this.laneAssist[this.sim.difficulty.id];
    this.context.offRoad!.cliff = this.cliffRules[this.sim.difficulty.id].mode;
    // Waiting for support (or exhausted walking) has a zero speed limit.
    // Motorbike steering requires a positive limit; still commit an idle step so
    // the body clock, support arrival and renderer keep advancing.
    if (this.sim.tandemRole === 'walker' && this.sim.params.maxSpeedMps === 0) {
      this.keyboard.release();
      this.impact = null;
      this.hazard = null;
      return { ...this.state, speedMps: 0, leanRad: 0 };
    }
    const input = this.sim.steering(this.keyboard.update(this.context.dtS));
    // Capture the command used by physics, including autopilot and support driving.
    this.soundThrottle = input.throttle;
    this.soundBrake = input.brake;
    const result = stepSteerRide(this.state, input, this.context);
    this.surface = result.surface;
    this.impact = result.impact;
    this.hazard = result.hazard;
    return result.state;
  }

  soundScene() {
    const { sim, state } = this;
    if (sim.paused || sim.preparing || sim.cutscene || sim.photo || sim.finished) return null;
    const segment = this.segments.get(state.segmentId)!;
    return buildSoundScene(
      {
        role: sim.tandemRole,
        crashed: Boolean(sim.activeCrash),
        rescuing: Boolean(sim.activeRescue),
        fuelL: sim.state.fuelL,
        speedMps: state.speedMps,
        maxSpeedMps: sim.params.maxSpeedMps,
        throttle: this.soundThrottle,
        brake: this.soundBrake,
        // Passengers bypass the physics grade calculation; use their current travel direction.
        travelGrade:
          sim.tandemRole === 'passenger'
            ? routeFrameAt(segment.points, state.distM).grade * state.dir
            : this.grade,
        surface: this.surface,
        lateralM: state.lateralM,
        roadHalfWidthM: this.context.roadHalfWidthM,
        raining: sim.weather.raining,
        clockMin: sim.state.clockMin,
      },
      state,
    );
  }

  commit(next: SteerRideState) {
    const from = this.state;
    this.sim.commit(this.state, next, this.context.dtS, this.grade, this.keyboard.input.brake);
    if (this.sim.tandemRole === 'passenger') {
      // Even a passenger eating at a POI follows the moving bike while locally paused.
      Object.assign(this.sim.rideState, next);
      this.drawnElevM = undefined;
    }
    this.state = next;
    this.riddenFrom ??= { x: from.x, y: from.y };
    this.contacts.record(from, next);
    if (this.impact?.kind === 'wall') this.sim.crash(this.impact.speedMps * 3.6, this.impact.hit);
    else if (this.impact?.kind === 'fall') this.cliffFall();
    this.rememberProjection();
  }

  meetVehicles(traffic: TrafficLayer) {
    const hit = this.contacts.check(traffic.vehicles);
    if (!hit) return;
    const { halts } = resolveHit(this.sim, this.state, this.context.network, hit);
    if (halts) traffic.halt(hit.vehicle.id);
    this.rememberProjection();
  }

  /** After running into a vehicle the rider goes on from their own lane, clear of everybody. */
  standUp(vehicles: readonly ActiveVehicle[], herds: readonly HerdSpawn[]) {
    const { network } = this.context;
    const bodies = vehicles.map(({ pose, profile }) => ({ ...profile, pose }));
    const spot = standUpSpot(network, this.state, bodies, herds);
    Object.assign(
      this.state,
      initSteerRide(network, { ...this.state, ...spot, speedMps: 0, leanRad: 0 }),
    );
    this.putDown();
    this.drawnElevM = undefined;
    this.settlingGround = false;
    this.surface = 'road';
    this.hazard = null;
  }

  /** Debug: fast up the wrong side of the road. */
  ramApproach() {
    Object.assign(
      this.state,
      initSteerRide(this.context.network, { ...this.state, lateralM: -1.6, speedMps: 12 }),
    );
    this.putDown();
  }

  wallApproach() {
    const span = this.guardRails.segments.find((entry) => entry.id === this.state.segmentId)
      ?.spans[0];
    if (!span) return;
    Object.assign(
      this.state,
      initSteerRide(this.context.network, {
        ...this.state,
        distM: (span.fromM + span.toM) / 2,
        lateralM: 0,
        dir: 1,
        speedMps: 12,
        leanRad: 0,
      }),
    );
    this.state.headingRad += (span.side * Math.PI) / 4;
    this.putDown();
  }

  herdApproach(life: LifeLayer): void {
    const segment = this.segments.get(this.state.segmentId)!;
    const herdM = life.forceHerd(this.state, segment.lengthM);
    if (herdM === undefined) return;
    Object.assign(
      this.state,
      initSteerRide(this.context.network, {
        ...this.state,
        distM: Math.max(0, herdM - 45),
        lateralM: 0,
        dir: 1,
        speedMps: 0,
        leanRad: 0,
      }),
    );
    this.putDown();
  }

  treeApproach(scenery: SceneryLayer): boolean {
    const near = scenery.obstaclesNear(this.state.x, this.state.y, 150);
    const distanceSquared = (tree: (typeof near)[number]) =>
      (tree.x - this.state.x) ** 2 + (tree.y - this.state.y) ** 2;
    const trees = near
      .filter((obstacle) => obstacle.shape === 'circle' && obstacle.kind === 'tree')
      .sort((a, b) => distanceSquared(a) - distanceSquared(b) || a.x - b.x || a.y - b.y);
    const segment = this.segments.get(this.state.segmentId)!;
    for (const tree of trees) {
      const projection = projectOntoPolyline(segment.points, tree);
      if (projection.offset > 40) continue;
      const a = segment.points[projection.segmentIndex]!;
      const b = segment.points[projection.segmentIndex + 1]!;
      // Smoothed route chainage can differ from geometric polyline length.
      const distM = a.distM + projection.t * (b.distM - a.distM);
      // A tree beyond a terminal endpoint stops the bike at the network boundary first.
      if (distM <= 0 || distM >= segment.lengthM) continue;
      const approach = initSteerRide(this.context.network, {
        ...this.state,
        distM,
        lateralM: 0,
        dir: 1,
        speedMps: 8,
        leanRad: 0,
      });
      // Identity checks keep the debug approach on a clear path to the actual drawn tree.
      if (sweepObstacles(near, approach.x, approach.y, tree.x, tree.y)?.obstacle !== tree) continue;
      approach.headingRad = Math.atan2(tree.x - approach.x, tree.y - approach.y);
      Object.assign(this.state, approach);
      this.putDown();
      return true;
    }
    return false;
  }

  cliffFall() {
    if (this.sim.paused) return;
    const rule = this.cliffRules[this.sim.difficulty.id];
    // Recover before cliffFall saves and anchors the scene, including a trip-ending fall.
    // Preserve SimSession's shared ride reference for saves and recovery publication.
    Object.assign(
      this.state,
      rescueToRoad(this.state, this.context.network, this.context.roadHalfWidthM),
    );
    this.putDown();
    this.drawnElevM = undefined;
    this.settlingGround = false;
    this.surface = 'road';
    this.hazard = null;
    this.impact = null;
    this.sim.cliffFall({ minutes: rule.rescueMinutes, priceVnd: rule.rescuePriceVnd });
  }

  endRescue() {
    // Recovery already happened before saving; repeated completion must not move the bike.
    this.sim.endRescue();
  }

  draw(camera: Camera, dtS: number, terrain: TerrainStreamer) {
    const segment = this.segments.get(this.state.segmentId)!;
    this.syncPose();
    const point = directedSampleAt(segment.points, this.state.distM, this.state.dir);
    this.fallbackElevM = point.elevM;
    if (this.surface === 'offroad') {
      // Cancel RiderModel's road lift off-road and blend away the terrain's anti-z-fighting sink.
      const t = Math.min(
        1,
        Math.max(0, (Math.abs(this.state.lateralM) - this.context.roadHalfWidthM - 1.5) / 2),
      );
      const weight = t * t * (3 - 2 * t);
      point.elevM +=
        (this.groundElevM(this.state.x, this.state.y) - RIDER_ROAD_LIFT_M - point.elevM) * weight;
      point.grade = this.groundGrade(this.state);
      // ChaseCamera samples its elevation profile along chainage; supply terrain along the bike's heading.
      for (let i = 0; i < this.groundCameraPoints.length; i++) {
        const sample = this.groundCameraPoints[i]!;
        const offset = i === 0 ? -16 : 16;
        const travel = offset * this.state.dir;
        sample.distM = this.state.distM + offset;
        sample.x = this.state.x + Math.sin(this.state.headingRad) * travel;
        sample.y = this.state.y + Math.cos(this.state.headingRad) * travel;
        const road = sampleRouteAt(segment.points, sample.distM).elevM;
        sample.elevM =
          road + (this.groundElevM(sample.x, sample.y) - RIDER_ROAD_LIFT_M - road) * weight;
      }
    }
    point.elevM = this.smoothGroundElevation(point.elevM, point.grade);
    this.headingRad = this.state.headingRad;
    point.headingRad = this.state.headingRad;
    // RiderModel adds lateral offset; remove it from the anchor so world XY stays authoritative.
    point.x = this.state.x - Math.cos(point.headingRad) * this.state.lateralM;
    point.y = this.state.y + Math.sin(point.headingRad) * this.state.lateralM;
    const pose =
      this.sim.content.photoOptions.poses.find((entry) => entry.id === this.sim.photo?.poseId) ??
      this.sim.mountedPhotoPose;
    this.model.setPose(this.sim.photo ? pose.id : null, pose.stance);
    const tandem = getTandemStore()?.getState().session.state;
    const partner =
      tandem?.kind === 'paired'
        ? friendLook(
            getRoomStore()
              ?.getState()
              .members.find((m) => m.userId === tandem.partnerId) ?? { userId: tandem.partnerId },
          )
        : undefined;
    const travel =
      this.sim.groupActivity.activity === 'support-ride'
        ? 'support-ride'
        : this.sim.tandemRole === 'walker'
          ? this.sim.groupActivity.activity === 'waiting-support'
            ? 'waiting-support'
            : 'walking'
          : this.sim.tandemRole;
    const bikeId =
      travel === 'support-ride'
        ? 'wave'
        : travel === 'passenger'
          ? // After handing over the bars, or a reload, that is still the bike of this trip.
            (this.tandemRuntime?.pairBikeId ?? this.sim.bikeId)
          : this.sim.bikeId;
    this.model.setBike(isBikeKind(bikeId) ? bikeId : 'wave');
    this.model.setTravelPose(
      travel,
      useCharacterStore.getState().look,
      partner,
      useKeepsakeStore.getState().worn,
      tandem?.kind === 'paired'
        ? (getRoomStore()
            ?.getState()
            .members.find((m) => m.userId === tandem.partnerId)?.keepsakes ?? EMPTY_KEEPSAKES)
        : EMPTY_KEEPSAKES,
    );
    this.model.update(this.state, point, point.grade);
    const crash = this.sim.activeCrash;
    const crashTimeS = crash ? Math.max(0, (performance.now() - crash.startedAtMs) / 1000) : 0;
    crashPose(
      crash?.tier ?? 'light',
      crash ? crashTimeS : CRASH_RECOVERY_MS.light / 1000,
      this.crashFrame,
    );
    this.model.applyCrash(this.crashFrame);
    this.model.animateTravel(this.state.speedMps, performance.now() / 1000);
    const photo = Boolean(this.sim.photo);
    const target = (this.photoTarget ??= this.canvas.closest<HTMLElement>('[data-world-ready]'));
    if (target) {
      this.writePhotoValue(target, 'cliffWarn', this.hazard && !this.sim.paused ? '1' : '0');
      this.writePhotoValue(target, 'crashFade', this.crashFrame.fade);
      target.style.setProperty('--crash-fade', String(this.crashFrame.fade));
      this.writePhotoValue(
        target,
        'denseBrush',
        Math.abs(this.state.lateralM) > this.context.roadHalfWidthM + 1.5 + OFFROAD_MAX_M - 10
          ? '1'
          : '0',
      );
      this.writePhotoValue(target, 'rideSegment', this.state.segmentId);
      this.writePhotoValue(target, 'rideDir', this.state.dir);
      this.writePhotoValue(target, 'rideHeadingRad', this.state.headingRad);
      this.writePhotoValue(target, 'rideLateral', this.state.lateralM);
      this.writePhotoValue(target, 'rideSurface', this.surface);
      this.writePhotoValue(target, 'rideElev', this.model.group.position.y);
      this.writePhotoValue(target, 'rideKm', this.state.distM / 1000);
      this.writePhotoValue(target, 'travelPose', this.model.travelPose);
      this.writePhotoValue(target, 'photoMode', photo ? '1' : '0');
      this.writePhotoValue(target, 'photoPose', pose.id);
      this.writePhotoValue(target, 'photoRider', this.model.standing ? 'standing' : 'mounted');
      this.writePhotoVector(target, 'photoRiderOffset', this.model.poseOffset);
    }
    const active = this.sim.cutscene;
    if (active) {
      if (!this.cutsceneStage || this.stagedCutscene !== active.definition) {
        this.cutsceneStage?.dispose();
        this.cutsceneStage = new CutsceneStage(
          active.definition,
          {
            x: this.state.x,
            y: this.state.y,
            elevM: this.model.group.position.y,
            headingRad: this.state.headingRad,
          },
          this.model.bikeId,
        );
        this.stagedCutscene = active.definition;
        this.scene.add(this.cutsceneStage.group);
      }
      this.model.group.visible = false;
      const state = this.cutsceneStage.update(
        camera,
        (performance.now() - active.startedAtMs) / 1000,
      );
      this.sim.setCutsceneSubtitles(state.subtitleKeys);
      if (!state.done) return;
      this.sim.endCutscene();
    }
    if (this.cutsceneStage) {
      this.cutsceneStage.dispose();
      this.cutsceneStage = undefined;
      this.stagedCutscene = undefined;
      this.model.group.visible = true;
      this.returningCamera = true;
      this.returnWeight = 1;
      this.returnPosition.copy(camera.position);
      this.returnRotation.copy(camera.quaternion);
    }
    if (photo) {
      if (!this.photoActive) {
        const lookState = this.look.state;
        this.look.dispose();
        this.look = new LookInput(this.canvas);
        this.look.state = lookState;
        this.photoCamera.enter(camera, this.model.group.position, terrain.group);
        this.photoActive = true;
      } else this.photoCamera.update(camera, dtS);
      if (target) {
        this.writePhotoVector(target, 'photoCamera', camera.position);
        this.writePhotoVector(target, 'photoAnchor', this.model.group.position);
        this.writePhotoValue(target, 'photoGround', this.photoCamera.groundY);
        this.writePhotoValue(target, 'photoYaw', this.photoCamera.state.yawRad);
        this.writePhotoValue(target, 'photoPitch', this.photoCamera.state.pitchRad);
      }
      return;
    }
    if (this.photoActive) {
      this.photoCamera.exit();
      this.photoActive = false;
      this.returningCamera = true;
      this.returnWeight = 1;
      this.returnPosition.copy(camera.position);
      this.returnRotation.copy(camera.quaternion);
    }
    this.chase.update(
      camera,
      dtS,
      this.state,
      this.surface === 'offroad' ? this.groundCameraPoints : segment.points,
      point,
      this.model.group.position,
      terrain.group,
      this.sim.paused ? this.look.state : this.look.update(dtS, this.state.speedMps),
      this.crashFrame.shakeM + (this.hazard && !this.sim.paused ? 0.03 : 0),
      crash ? crashTimeS : performance.now() / 1000,
      travel === 'passenger' || travel === 'support-ride',
    );
    if (this.returningCamera) {
      // Decay an offset from the moving chase view so returning cannot trail the bike forever.
      if (this.returnWeight === 1) this.returnPosition.sub(camera.position);
      this.returnWeight *= Math.exp(-7 * dtS);
      camera.position.addScaledVector(this.returnPosition, this.returnWeight);
      camera.quaternion.slerp(this.returnRotation, this.returnWeight);
      this.returningCamera = this.returnWeight > 0.001;
    }
  }

  dispose() {
    this.tandemRuntime?.detach();
    this.unsubscribeCharacter();
    window.removeEventListener('pagehide', this.saveOnPageHide);
    document.removeEventListener('visibilitychange', this.saveOnHidden);
    window.removeEventListener('keydown', this.photoKey);
    this.cutsceneStage?.dispose();
    this.photoCamera.dispose();
    this.look.dispose();
    this.keyboard.dispose();
    this.model.dispose();
  }
}

// Keep simulation orchestration outside React; components only mount and draw the runtime.
class WorldRuntime {
  readonly scenery: SceneryLayer;
  readonly flowers = new FlowerLayer();
  readonly roadside: RoadsideLayer;
  readonly life: LifeLayer | undefined;
  readonly questPeople: QuestPeopleLayer | undefined;
  readonly scenes: RoadsideSceneLayer | undefined;
  readonly traffic: TrafficLayer | undefined;
  readonly water: WaterLayer;
  readonly guardRails: GuardRailLayer;
  readonly landmarks: LandmarkLayer;
  readonly markers: PoiMarkers;
  readonly buildings: PoiBuildingLayer;
  readonly roads: RoadStreamer;
  readonly terrain: TerrainStreamer;
  readonly fly: FlyCamera | undefined;
  readonly ride: RideSession | undefined;
  private readonly configuredSyncs = new WeakSet<GroupRideSync>();
  private remoteRiders: RemoteRiders | undefined;
  private readonly route: Route;
  private readonly network: RoadNetwork;
  private readonly content: Pick<Data['content'], 'haGiangTrip'>;
  private readonly segments: Map<string, NetworkSegment>;
  private readonly flyPosition = { segmentId: '', distM: 0, dir: 1 as const, odometerM: 0 };
  private readonly scene: ThreeScene;
  private initialized = false;
  private areaReady = false;
  private readinessFrontier = new ReadinessFrontier();
  private failed = false;
  private loggedError = false;
  private elapsed = 0;
  private frames = 0;
  private debugTree = new URLSearchParams(window.location.search).get('tree') === '1';
  private nextTreeAttemptMs = 0;
  private debugWall = new URLSearchParams(window.location.search).get('wall') === '1';
  private debugHerd = new URLSearchParams(window.location.search).get('herd') === '1';
  private debugTraffic = VEHICLE_KINDS.find(
    (kind) => kind === new URLSearchParams(window.location.search).get('traffic'),
  );
  private debugRam = VEHICLE_KINDS.find(
    (kind) => kind === new URLSearchParams(window.location.search).get('ram'),
  );
  private debugCrash = new URLSearchParams(window.location.search).get('crash');
  private debugCliff = (() => {
    const value = new URLSearchParams(window.location.search).get('cliff') ?? '';
    return /^[1-3]$/.test(value) ? Number(value) : 0;
  })();
  private debugCutscene = new URLSearchParams(window.location.search).get('cutscene');
  private readonly audio: WorldAudio;
  private readonly detachHorn: () => void;
  private readonly detachWave: () => void;
  private lifeSignature = '';
  private readonly holds: HerdSpawn[] = [];

  constructor(data: Data, scene: ThreeScene, canvas: HTMLElement) {
    this.route = data.route;
    this.network = data.content.haGiangNetwork;
    this.content = data.content;
    this.segments = new Map(this.network.segments.map((segment) => [segment.id, segment]));
    this.flyPosition.segmentId = data.route.id;
    this.scene = scene;
    const projection = createLocalProjection(this.network.origin);
    const stops = placeLandmarks(this.network, data.content.stopLandmarks);
    this.buildings = new PoiBuildingLayer(
      placePoiBuildings({
        network: this.network,
        mainSegmentId: data.route.id,
        pois: data.content.haGiangPois.pois,
        catalog: data.content.poiBuildingCatalog,
        guardRails: data.content.haGiangGuardRails,
        keepOut: [
          ...[...data.content.landmarks, ...data.content.branchLandmarks].map((l) => ({
            ...projection.toLocal(l),
            radiusM: l.exclusionM,
          })),
          ...stops.map((l) => ({ x: l.x, y: l.y, radiusM: l.exclusionM })),
        ],
      }).placed,
    );
    scene.add(this.buildings.group);
    this.markers = new PoiMarkers(
      data.content.haGiangNetwork,
      data.route.id,
      data.content.haGiangPois.pois,
      canvas.closest<HTMLElement>('[data-world-ready]'),
      this.buildings.placements,
    );
    scene.add(this.markers.group);
    this.roads = new RoadStreamer(data.content.haGiangNetwork);
    this.terrain = new TerrainStreamer(this.network, data.index);
    this.water = new WaterLayer(data.content.haGiangWater.rivers);
    scene.add(this.water.group);
    this.guardRails = new GuardRailLayer(
      this.network,
      data.content.haGiangGuardRails,
      this.terrain,
    );
    scene.add(this.guardRails.group);
    if (new URLSearchParams(window.location.search).get('fly') === '1') {
      this.fly = new FlyCamera(data.route);
      window.addEventListener('keydown', this.fly.key);
    } else {
      this.ride = new RideSession(
        data.route,
        data.params,
        data.difficulties,
        data.content,
        canvas,
        scene,
        this.terrain,
        // Scenery is constructed below using the ride seed; resolve the same layer lazily.
        (x, y, radiusM) =>
          this.landmarks.obstaclesNear(
            x,
            y,
            radiusM,
            this.buildings.obstaclesNear(
              x,
              y,
              radiusM,
              this.roadside.obstaclesNear(x, y, radiusM, this.scenery.obstaclesNear(x, y, radiusM)),
            ),
          ),
      );
      scene.add(this.ride.model.group);
    }
    const seed =
      this.ride?.sim.seed ?? Number(new URLSearchParams(window.location.search).get('seed') ?? 1);
    const landmarks = placeLandmarks(data.content.haGiangNetwork, [
      ...data.content.landmarks,
      ...data.content.branchLandmarks,
    ]);
    landmarks.push(...stops);
    this.landmarks = new LandmarkLayer(landmarks);
    this.scenery = new SceneryLayer(
      data.content.haGiangNetwork,
      Number.isSafeInteger(seed) ? seed : 1,
      [
        ...landmarks.map((l) => ({ x: l.x, z: l.y, radiusM: l.exclusionM })),
        ...buildingExclusions(this.buildings.placements),
      ],
      data.route.id,
    );
    scene.add(this.flowers.group);
    // One object for both layers: people walk around exactly the stones that are drawn.
    const sites = {
      buildings: this.buildings.placements,
      landmarks: landmarks.map((l) => ({ x: l.x, y: l.y, radiusM: l.exclusionM })),
      signs: this.markers.standaloneSigns,
    };
    this.roadside = new RoadsideLayer(this.network, haGiangRoadside(sites));
    scene.add(this.roadside.group);
    if (this.ride) {
      this.scenes = new RoadsideSceneLayer(sites);
      scene.add(this.scenes.group);
      const lifeSeed = Number.isSafeInteger(seed) ? seed : 1;
      this.life = new LifeLayer(this.network, lifeSeed, sites, this.scenes.follow(this.ride.sim));
      scene.add(this.life.group);
      this.questPeople = new QuestPeopleLayer(sites);
      scene.add(this.questPeople.group);
      this.traffic = new TrafficLayer(this.network, Number.isSafeInteger(seed) ? seed : 1);
      scene.add(this.traffic.group);
      const { life, traffic } = this;
      this.ride.sim.surroundings = (from, choose) =>
        autopilotSurroundings(this.network, from, life.herdsToCross, traffic.vehicles, choose);
    }
    scene.add(this.roads.group, this.terrain.group, this.scenery.group, this.landmarks.group);
    this.audio = new WorldAudio(() => (this.areaReady ? (this.ride?.soundScene() ?? null) : null));
    if (this.ride) this.ride.sim.onSound = (effect) => this.audio.playEffect(effect);
    this.detachHorn = getHornClient().attach({
      enabled: () => hornRideEnabled(this.ride?.sim, Boolean(this.fly)),
      play: (gain) => {
        // Also runs for a friend's horn, but only when it is near enough to be heard.
        this.life?.greet(true);
        this.audio.playEffect('horn', gain);
      },
      distanceTo: (userId) => {
        const ride = this.ride;
        const room = getRoomStore()?.getState();
        if (!ride?.sim.group || ride.sim.group.code !== room?.room?.code) return null;
        const pair = getTandemStore()?.getState().session.state;
        return hornDistanceTo(
          userId,
          ride.state,
          getGroupRideSync()?.friends() ?? [],
          this.network.segments,
          pair?.kind === 'paired' ? pair.partnerId : undefined,
        );
      },
    });
    this.detachWave = getWaveClient().attach({
      enabled: () => hornRideEnabled(this.ride?.sim, Boolean(this.fly)),
      wave: () => {
        this.ride?.model.wave(performance.now() / 1000);
        this.life?.greet(false);
      },
    });
  }

  private around(ride: RideSession, dtS: number) {
    const { sim } = ride;
    // While the ride waits for missing ground nobody else may drive on into the frozen bike.
    const waits = !this.areaReady && !ride.riddenFrom;
    return {
      dtS: sim.paused || waits ? 0 : dtS,
      rider: ride.state,
      scene: {
        clockMin: sim.state.clockMin,
        raining: sim.weather.raining,
        seasonId: sim.seasonId,
      },
      hidden: Boolean(sim.cutscene),
    };
  }

  /** Before the ride is drawn, so that nobody sees the bike inside a vehicle. */
  private moveTraffic(dtS: number) {
    const { life, traffic, ride, holds } = this;
    if (!life || !traffic || !ride) return;
    // Continuing a saved trip changes sim.seed after the world was constructed.
    traffic.setSeed(ride.sim.seed);
    holds.length = 0;
    if (traffic.count > 0) for (const herd of life.blockingHerds()) holds.push(herd.spawn);
    const { lateralM } = ride.state;
    const onRoad = Math.abs(lateralM) <= RIDE_ROAD_HALF_WIDTH_M + STEER_SHOULDER_M;
    traffic.move({
      ...this.around(ride, dtS),
      riderLateralM: onRoad ? lateralM : undefined,
      holds,
      roads: this.roads,
    });
    ride.meetVehicles(traffic);
  }

  private updateLife(dtS: number, camera: Camera) {
    const { life, traffic, ride } = this;
    if (!life || !traffic || !ride) return;
    life.setSeed(ride.sim.seed, this.scenes?.scenes);
    life.update({
      ...this.around(ride, dtS),
      riddenFrom: ride.riddenFrom,
      camera,
      detail: this.scenery.detail.level,
      terrain: this.terrain,
    });
    traffic.show(camera);
    const around = {
      ...this.around(ride, dtS),
      riddenFrom: ride.riddenFrom,
      terrain: this.terrain,
    };
    this.questPeople?.update(around);
    this.scenes?.update({ ...around, detail: this.scenery.detail.level });
  }

  recordRender(): void {
    this.frames++;
  }

  update(
    camera: Camera,
    dt: number,
    report: (stats: Stats) => void,
    drawCalls: number,
    pace?: SceneryPace,
  ) {
    this.ride?.updateTandem();
    if (this.debugCutscene && this.areaReady && this.ride && !this.ride.sim.paused) {
      this.ride.sim.playCutscene(this.debugCutscene);
      this.debugCutscene = null;
    }
    if (this.debugHerd && this.areaReady && this.ride && this.life && !this.ride.sim.paused) {
      this.ride.herdApproach(this.life);
      this.debugHerd = false;
    }
    if (this.debugTraffic && this.areaReady && this.ride && !this.ride.sim.paused) {
      this.traffic?.force(this.debugTraffic, this.ride.state);
      this.debugTraffic = undefined;
    }
    if (this.debugRam && this.areaReady && this.ride && !this.ride.sim.paused) {
      this.traffic?.force(this.debugRam, this.ride.state);
      this.ride.ramApproach();
      this.debugRam = undefined;
    }
    if (this.debugWall && this.areaReady && this.ride && !this.ride.sim.paused) {
      this.ride.wallApproach();
      this.debugWall = false;
    }
    if (
      this.debugTree &&
      this.areaReady &&
      this.ride &&
      !this.ride.sim.paused &&
      performance.now() >= this.nextTreeAttemptMs
    ) {
      // Placement streams over multiple frames, so retry without scanning on every frame.
      this.nextTreeAttemptMs = performance.now() + 500;
      if (this.scenery.obstacleCount > 0 && this.ride.treeApproach(this.scenery))
        this.debugTree = false;
    }
    const rescue = this.ride?.sim.activeRescue;
    if (rescue && !rescue.cutscene && performance.now() - rescue.startedAtMs >= RESCUE_SCREEN_MS)
      this.ride?.endRescue();
    if (this.debugCliff > 0 && this.areaReady && this.ride && !this.ride.sim.paused) {
      this.ride.cliffFall();
      this.debugCliff--;
    }
    const crash = this.ride?.sim.activeCrash;
    if (crash && performance.now() - crash.startedAtMs >= CRASH_RECOVERY_MS[crash.tier]) {
      if (crash.hit === 'vehicle')
        this.ride?.standUp(this.traffic?.vehicles ?? [], this.life?.herdsToCross ?? []);
      this.ride?.sim.endCrash();
    }
    if (this.debugCrash !== null && this.areaReady && this.ride && !this.ride.sim.paused) {
      const kmh = Number(this.debugCrash);
      if (this.debugCrash.trim() !== '' && Number.isFinite(kmh) && kmh >= 0)
        this.ride.sim.crash(kmh);
      this.debugCrash = null;
    }
    if (this.ride) this.ride.riddenFrom = undefined;
    const steps = frameSteps(dt);
    const frameDt = steps.reduce((sum, step) => sum + step, 0);
    const wasReady = this.areaReady;
    const hadFailed = this.failed;
    // Even a zero-duration frame must pump streaming and refresh readiness.
    // Repeat full proposals, readiness checks and commits with the same dt so taxi
    // acceleration preserves steering and collision physics. Other roles repeat once.
    simulation: for (const step of steps.length ? steps : [0]) {
      for (let repeat = 0; repeat < (this.ride?.sim.timeScale ?? 1); repeat++) {
        const nextRide = this.ride?.propose(step);
        const distM = this.ride?.state.distM ?? this.fly?.distM ?? 0;
        const nextDistM = nextRide?.distM ?? this.fly?.nextDistance(step) ?? distM;
        this.flyPosition.distM = nextDistM;
        this.flyPosition.odometerM = nextDistM;
        const required = this.readinessFrontier.requirePosition(nextRide ?? this.flyPosition);
        const roadReady = this.roads.update(required.segmentId, required.distM, required.dir);
        const current = this.ride?.state ?? this.flyPosition;
        const point = sampleRouteAt(this.segments.get(current.segmentId)!.points, distM);
        // Lookahead follows junctions instead of interpreting another segment's distance locally.
        const ahead = advance(
          this.network,
          required,
          400,
          preferSameSegment(required.segmentId),
        ).pos;
        const aheadPoint = sampleRouteAt(this.segments.get(ahead.segmentId)!.points, ahead.distM);
        const terrainReady = this.terrain.update(point, aheadPoint);
        this.failed = Boolean(this.terrain.error);
        this.areaReady = roadReady && terrainReady && !this.failed;
        this.readinessFrontier.resolve(this.areaReady);
        this.initialized ||= this.areaReady;
        // Retain speed, but discard the rest of this frame while waiting for chunks.
        if (!this.areaReady) break simulation;
        if (this.ride && nextRide) this.ride.commit(nextRide);
        else if (this.fly) this.fly.distM = nextDistM;
      }
    }
    if (this.failed && !this.loggedError) {
      console.error('Terrain streaming failed', this.terrain.error);
      this.loggedError = true;
    }
    const changed = this.areaReady !== wasReady || this.failed !== hadFailed;
    // The player throttles scene construction too, so this frame hook allocates no audio data.
    this.audio.update();
    this.water.update(this.terrain);
    this.guardRails.update(this.terrain);
    this.moveTraffic(frameDt);
    if (this.ride) this.ride.draw(camera, frameDt, this.terrain);
    else this.fly?.update(camera, frameDt, false);
    if (this.ride?.sim.group) {
      const groupPhoto = getGroupPhoto(this.ride.groupPhotoSession);
      // Countdown and pose broadcasts run even while photo mode pauses the simulation.
      if (groupPhoto?.tick() === 'capture') requestGroupCapture();
      const sync = getGroupRideSync();
      if (sync) {
        // A room change creates a new sync; configure each instance once, not every frame.
        if (!this.configuredSyncs.has(sync)) {
          const content = this.content;
          // Trip progress keeps the return loop ahead even as distance from the origin shrinks.
          sync.setNetwork(
            this.network,
            { segmentId: this.route.id, distM: 0, dir: 1 },
            (pos, loopVisited) =>
              tripProgressM(this.network, content.haGiangTrip, pos, loopVisited),
          );
          this.configuredSyncs.add(sync);
        }
        if (!this.remoteRiders) {
          this.remoteRiders = new RemoteRiders(this.ride.sim.content.photoOptions.poses);
          this.scene.add(this.remoteRiders.group);
        }
        sync.tick(
          this.ride.state,
          this.ride.sim.paused,
          this.ride.sim.groupActivity,
          this.ride.sim.content.trip && this.ride.sim.content.network
            ? this.ride.sim.loopVisited
            : undefined,
        );
        this.remoteRiders.update(
          sync.friends(),
          this.network,
          this.route.id,
          this.ride.state,
          camera,
          groupPhoto?.poses(),
          this.ride.groundElevM,
          getRoomStore()?.getState().members,
          getTandemStore()?.getState().session.state,
        );
      } else this.clearRemoteRiders();
    } else this.clearRemoteRiders();
    // Continuing a saved trip changes sim.seed after the world was constructed.
    if (this.ride) this.scenery.setSeed(this.ride.sim.seed);
    if (this.ride && this.scenes) {
      const waiting = this.scenes.follow(this.ride.sim);
      this.scenery.leaveRoomFor(waiting);
      this.roadside.leaveRoomFor(waiting);
    }
    const season = seasonById(this.ride?.sim.seasonId ?? 'hoa-dao');
    this.scenery.setSeason(season);
    this.terrain.setSeason(season);
    this.scenery.update(this.terrain, camera, pace);
    // Hoạt cảnh dùng sân khấu riêng; không dựng LOD hoa theo camera sân khấu.
    this.flowers.group.visible = !this.ride?.sim.cutscene;
    if (this.flowers.group.visible)
      this.flowers.update(this.terrain, this.scenery, season, this.ride?.sim.seed ?? 1, camera);
    this.roadside.update({
      dtS: frameDt,
      // Scenes play while the ride is paused, and the scarves in them need the wind.
      windS: this.ride?.sim.paused && !this.ride.sim.cutscene ? 0 : frameDt,
      camera,
      terrain: this.terrain,
      season,
      detail: this.scenery.detail.level,
    });
    this.updateLife(frameDt, camera);
    this.landmarks.update(camera, this.terrain.group);
    this.buildings.update(
      this.ride?.state ?? { x: camera.position.x, y: -camera.position.z },
      this.terrain.group,
      this.scenery.detail.level,
    );
    this.buildings.group.visible = !this.ride?.sim.cutscene;
    this.markers.update(this.ride?.state ?? this.flyPosition, camera, this.terrain.group);
    // POI signs belong to navigation and can obscure actors at the scene origin.
    const poiMarkersVisible = !this.ride?.sim.cutscene;
    const markersChanged = this.markers.group.visible !== poiMarkersVisible;
    this.markers.group.visible = poiMarkersVisible;
    // A wave or a greeting lasts a few seconds, so it is reported when it starts and ends.
    const life = this.life;
    const { traffic } = this;
    const lifeSignature = `${life && life.waving > 0}:${life && life.dodging > 0}:${life?.greeting}:${life?.herdPhase}:${traffic?.count}:${traffic?.flashing}`;
    const lifeChanged = lifeSignature !== this.lifeSignature;
    this.lifeSignature = lifeSignature;
    this.elapsed += dt;
    if (this.elapsed >= 1 || changed || markersChanged || lifeChanged) {
      report({
        friends: this.remoteRiders?.count ?? 0,
        friendKm: this.remoteRiders?.friendKm ?? '',
        friendActivities: this.remoteRiders?.friendActivities ?? '',
        friendSegments: this.remoteRiders?.friendSegments ?? '',
        friendPoses: this.remoteRiders?.friendPoses ?? '',
        friendLooks: this.remoteRiders?.friendLooks ?? '[]',
        friendKeepsakes: this.remoteRiders?.friendKeepsakes ?? '[]',
        sceneryInstances: this.scenery.count,
        waterPieces: this.water.visible,
        guardRails: this.guardRails.visible,
        obstacles: this.scenery.obstacleCount,
        guardNear: this.ride ? this.guardRails.near(this.ride.state.x, this.ride.state.y) : 0,
        landmarks: this.landmarks.visible.join(','),
        lookYawDeg: Math.round(((this.ride?.look.state.yawRad ?? 0) * 180) / Math.PI),
        rideHeadingDeg: ((this.ride?.headingRad ?? 0) * 180) / Math.PI,
        markers: this.markers.count,
        poiBuildings: this.buildings.count,
        poiMarkersVisible,
        drawCalls,
        lifePeople: life?.people ?? 0,
        lifeAnimals: life?.animals ?? 0,
        lifeWaving: life?.waving ?? 0,
        lifeDodging: life?.dodging ?? 0,
        lifeGreeting: life?.greeting ?? '',
        questPeople: this.questPeople?.count ?? 0,
        scenePeople: this.scenes?.count ?? 0,
        herdPhase: life?.herdPhase ?? 'none',
        traffic: traffic?.count ?? 0,
        trafficKinds: traffic?.kinds ?? '',
        trafficNearestM: traffic?.nearestM?.toFixed(1) ?? '',
        trafficFlashing: traffic?.flashing ?? 0,
        fps: Math.round(this.frames / this.elapsed),
        km: (this.ride?.state.distM ?? this.fly?.distM ?? 0) / 1000,
        speedKmh: Math.round((this.ride?.state.speedMps ?? 0) * 3.6),
        roads: this.roads.meshes.size,
        tiles: this.terrain.meshes.size,
        ready: this.areaReady,
        initialized: this.initialized,
        failed: this.failed,
      });
      this.elapsed = 0;
      this.frames = 0;
    }
  }

  private clearRemoteRiders() {
    if (!this.remoteRiders) return;
    this.scene.remove(this.remoteRiders.group);
    this.remoteRiders.dispose();
    this.remoteRiders = undefined;
  }

  dispose(scene: ThreeScene) {
    this.detachHorn();
    this.detachWave();
    if (this.ride) {
      this.ride.sim.onSound = undefined;
      this.ride.sim.surroundings = undefined;
    }
    this.audio.dispose();
    this.clearRemoteRiders();
    if (this.fly) window.removeEventListener('keydown', this.fly.key);
    if (this.ride) {
      scene.remove(this.ride.model.group);
      this.ride.dispose();
    }
    scene.remove(this.roads.group, this.terrain.group);
    scene.remove(this.scenery.group, this.landmarks.group);
    scene.remove(this.water.group);
    this.water.dispose();
    scene.remove(this.guardRails.group);
    this.guardRails.dispose();
    scene.remove(this.flowers.group);
    this.flowers.dispose();
    scene.remove(this.roadside.group);
    this.roadside.dispose();
    if (this.questPeople) scene.remove(this.questPeople.group);
    this.questPeople?.dispose();
    if (this.scenes) scene.remove(this.scenes.group);
    this.scenes?.dispose();
    if (this.life) scene.remove(this.life.group);
    this.life?.dispose();
    if (this.traffic) scene.remove(this.traffic.group);
    this.traffic?.dispose();
    this.scenery.dispose();
    this.landmarks.dispose();
    scene.remove(this.markers.group);
    this.markers.dispose();
    scene.remove(this.buildings.group);
    this.buildings.dispose();
    this.roads.dispose();
    this.terrain.dispose();
  }
}

/** A device this slow needs every remedy at once. */
const HOPELESS_MS = 100;
/** Share of the pixels per side it draws, whatever covers the world. */
const HOPELESS_SCALE = 0.5;
const STILL_DRAWS = 10;
const fullPixelRatio = () => Math.min(1.5, Math.max(1, window.devicePixelRatio));

function Scene({
  data,
  report,
  target,
  positionRef,
  passport,
  onPixelRatio,
}: {
  data: Data;
  passport?: PassportSink;
  positionRef: RefObject<NetPos | null>;
  report: (stats: Stats) => void;
  onPixelRatio: (ratio: number) => void;
  target: RefObject<HTMLDivElement | null>;
}) {
  const { scene, gl, camera, setFrameloop, invalidate, setDpr } = useThree();
  const pace = useRef({
    loop: new RenderYield(),
    scale: new RenderScale(),
    /** Wait asked for after the last frame, and whether it was served in full. */
    waitMs: 0,
    waited: true,
    drew: true,
    /** Of the last frame that drew the scene. */
    costMs: 0,
  });
  const [yieldRender, setYieldRender] = useState(false);
  const nextFrame = useRef<number | undefined>(undefined);
  const lastDraw = useRef({
    atMs: -Infinity,
    position: new Vector3(),
    rotation: new Quaternion(),
    role: '',
    animateUntilMs: 0,
    /** Draws in a row of a view that had not changed. */
    still: 0,
  });
  useEffect(() => registerPhotoRenderer(() => ({ gl, scene, camera })), [gl, scene, camera]);
  const throttleRender = useGameStore((state) =>
    shouldThrottleRender({
      paused: Boolean(state?.session.paused),
      cutscene: Boolean(state?.session.cutscene),
      photo: Boolean(state?.session.photo),
      activeCrash: Boolean(state?.session.activeCrash),
    }),
  );
  useEffect(() => {
    setFrameloop(throttleRender || yieldRender ? 'demand' : 'always');
    invalidate();
  }, [throttleRender, yieldRender, setFrameloop, invalidate]);
  useEffect(() => () => window.clearTimeout(nextFrame.current), []);
  const runtime = useRef<WorldRuntime | null>(null);
  useEffect(() => {
    const current = new WorldRuntime(data, scene, gl.domElement);
    runtime.current = current;
    return () => {
      current.dispose(scene);
      runtime.current = null;
    };
  }, [data, scene, gl]);
  useEffect(() => {
    runtime.current?.ride?.sim.setPassport(passport);
  }, [passport, data, scene, gl]);
  useFrame(({ camera, gl }, dt) => {
    // A slow renderer must leave time for input and network delivery on the main thread.
    const { loop, scale, waitMs, waited, drew } = pace.current;
    // A frame that input asked for early hides how long the loop really waited.
    const frame = { frameMs: dt * 1000, waitedMs: waitMs, drew: drew && waited };
    if (frame.drew) pace.current.costMs = Math.max(0, frame.frameMs - waitMs);
    if (loop.sample(frame)) setYieldRender(loop.active);
    const photo = Boolean(runtime.current?.ride?.sim.photo);
    if (!throttleRender && !photo) scale.sample(frame);
    // A photo is worth a slow moment: it is saved as sharp as the screen allows.
    const share = loop.active ? HOPELESS_SCALE : photo ? 1 : scale.value;
    const pixelRatio = fullPixelRatio() * share;
    if (Math.abs(gl.getPixelRatio() - pixelRatio) > 0.001) {
      // Resized here, in front of the draw of this same frame, so no empty canvas shows. The
      // canvas gets the value as a prop too, or its next React render would undo it.
      setDpr(pixelRatio);
      onPixelRatio(pixelRatio);
    }
    // Đọc số liệu frame trước để đo chi phí cảnh mà không tạo thêm lượt render.
    const telemetry = document.querySelector<HTMLElement>('[data-ride-speed]');
    if (telemetry) {
      telemetry.dataset.renderTriangles = String(gl.info.render.triangles);
      telemetry.dataset.renderScale = String(share);
    }
    runtime.current?.update(camera, dt, report, gl.info.render.calls, {
      ...frame,
      // Fewer pixels show far less than fewer trees and no shadows, so they go first.
      hopeless: loop.hopeless,
      spareScenery: !scale.exhausted && frame.frameMs - frame.waitedMs < HOPELESS_MS,
    });
    positionRef.current = runtime.current?.ride?.state ?? null;
  });
  useFrame(({ gl, scene, camera }) => {
    const last = lastDraw.current;
    const nowMs = performance.now();
    const ride = runtime.current?.ride;
    const sim = ride?.sim;
    const role = sim?.tandemRole ?? '';
    if (last.role !== role) {
      last.role = role;
      last.animateUntilMs = nowMs + 3000;
    }
    // On an overloaded renderer, coalesce unchanged views while continuing simulation
    // and network updates. Camera input, moving riders and presentation still draw live.
    const moving =
      (ride?.state.speedMps ?? 0) !== 0 ||
      camera.position.distanceToSquared(last.position) > 0.000001 ||
      camera.quaternion.angleTo(last.rotation) > 0.00001 ||
      getGroupRideSync()
        ?.friends()
        .some((friend) => friend.motion.speedMps !== 0 || friend.motion.activity === 'crash');
    const animate = sim?.cutscene || sim?.photo || sim?.activeCrash || nowMs < last.animateUntilMs;
    // Nothing moves, so a frame that takes seconds need not take the whole thread as well.
    const stillMs = Math.max(1000, 3 * pace.current.costMs);
    if (moving || animate) last.still = 0;
    // A few draws first, or a slow device would go unnoticed until the ride begins.
    const mayRest = yieldRender || (throttleRender && last.still >= STILL_DRAWS);
    const draws =
      !document.hidden && (!mayRest || moving || animate || nowMs - last.atMs >= stillMs);
    if (draws) {
      gl.render(scene, camera);
      runtime.current?.recordRender();
      last.atMs = nowMs;
      last.still += 1;
      last.position.copy(camera.position);
      last.rotation.copy(camera.quaternion);
    }
    window.clearTimeout(nextFrame.current);
    const waitMs = throttleRender ? THROTTLE_WAIT_MS : yieldRender ? YIELD_WAIT_MS : 0;
    Object.assign(pace.current, { waitMs, waited: waitMs === 0, drew: draws });
    if (waitMs)
      // Schedule after submission completes, rather than keeping another RAF queued
      // throughout a long software-rendered frame. Input and network tasks get a turn.
      nextFrame.current = window.setTimeout(() => {
        pace.current.waited = true;
        invalidate();
      }, waitMs);
  }, 1);
  return (
    <SkyWeather
      source={() => runtime.current?.ride}
      detail={() => runtime.current?.scenery.detail.level ?? 1}
      target={target}
    />
  );
}

export function World({ passport }: { passport?: PassportSink }) {
  const { passport: passportStore } = usePassport();
  const audiblePassport = useMemo(
    () => (passport ? passportSoundSink(passport, passportStore.getState) : undefined),
    [passport, passportStore],
  );
  const worn = useKeepsakeStore((state) => state.worn);
  const worldRef = useRef<HTMLDivElement>(null);
  const [pixelRatio, setPixelRatio] = useState(fullPixelRatio);
  useEffect(() => {
    // Lời mời chơi đôi có thể tới trước khi mở menu điểm dừng đầu tiên, nên phải nghe ngay từ đầu.
    getDuoClient();
  }, []);
  useEffect(() => {
    const store = getRoomStore();
    const report = () => {
      const state = store?.getState();
      // Presence telemetry is available in the lobby, before motion and 3D models exist.
      if (worldRef.current)
        worldRef.current.dataset.memberLooks = JSON.stringify(
          state?.members
            .filter((member) => member.userId !== state.userId)
            .map(({ userId, look }) => ({ userId, look })) ?? [],
        );
    };
    report();
    return store?.subscribe(report);
  }, []);
  const fly = new URLSearchParams(window.location.search).get('fly') === '1';
  const [data, setData] = useState<Data>();
  const positionRef = useRef<NetPos | null>(null);
  const miniMap = useMemo(
    () =>
      data
        ? {
            network: data.content.haGiangNetwork,
            route: data.route,
            pois: data.content.haGiangPois.pois,
            position: positionRef,
          }
        : null,
    [data],
  );
  const [stats, setStats] = useState<Stats>({
    friends: 0,
    friendKm: '',
    friendActivities: '',
    friendSegments: '',
    friendPoses: '',
    friendLooks: '[]',
    friendKeepsakes: '[]',
    sceneryInstances: 0,
    waterPieces: 0,
    guardRails: 0,
    obstacles: 0,
    guardNear: 0,
    landmarks: '',
    lookYawDeg: 0,
    rideHeadingDeg: 0,
    markers: 0,
    poiBuildings: 0,
    poiMarkersVisible: true,
    drawCalls: 0,
    lifePeople: 0,
    lifeAnimals: 0,
    lifeWaving: 0,
    lifeDodging: 0,
    lifeGreeting: '',
    questPeople: 0,
    scenePeople: 0,
    herdPhase: 'none',
    traffic: 0,
    trafficKinds: '',
    trafficNearestM: '',
    trafficFlashing: 0,
    initialized: false,
    fps: 0,
    km: 0,
    speedKmh: 0,
    roads: 0,
    tiles: 0,
    ready: false,
    failed: false,
  });
  useEffect(() => {
    let active = true;
    // Keep content lazy, as loadWorld does, instead of pulling the full route into the entry bundle.
    void Promise.all([loadWorld(), import('@phuot/content')])
      .then(([loaded, content]) => {
        if (active)
          setData({
            ...loaded,
            content,
            params: content.defaultMotorbike,
            difficulties: content.difficulties,
          });
      })
      .catch((error: unknown) => {
        if (active) {
          console.error('World loading failed', error);
          setStats((s) => ({ ...s, failed: true }));
        }
      });
    return () => {
      active = false;
    };
  }, []);
  const titleOpen = useTitleStore((state) => state.open);
  useEffect(() => {
    // Màn mở đầu nằm ngoài World nhưng phải biết khi nào đường đã sẵn sàng hay tải hỏng.
    useTitleStore.setState({ worldReady: stats.ready && !stats.failed, failed: stats.failed });
  }, [stats.ready, stats.failed]);
  return (
    <div
      className="h-full w-full"
      // Che bằng màn mở đầu chứ không gỡ ra: canvas phải vẽ để kịp nhận biết máy yếu.
      inert={titleOpen}
      aria-hidden={titleOpen || undefined}
      data-friends={stats.friends}
      data-friend-km={stats.friendKm}
      data-friend-activities={stats.friendActivities}
      data-friend-segments={stats.friendSegments}
      data-friend-poses={stats.friendPoses}
      data-friend-looks={stats.friendLooks}
      data-keepsakes={worn.join(' ')}
      data-friend-keepsakes={stats.friendKeepsakes}
      data-photo-mode="0"
      data-world-ready={stats.ready && !stats.failed}
      data-poi-buildings={stats.poiBuildings}
      data-poi-markers={stats.markers}
      data-poi-markers-visible={stats.poiMarkersVisible ? '1' : '0'}
      data-draw-calls={stats.drawCalls}
      data-ride-speed={stats.speedKmh}
      data-ride-heading={stats.rideHeadingDeg.toFixed(1)}
      data-scenery-instances={stats.sceneryInstances}
      data-water-pieces={stats.waterPieces}
      data-guard-rails={stats.guardRails}
      data-obstacles={stats.obstacles}
      data-guard-near={stats.guardNear}
      data-landmarks-visible={stats.landmarks}
      data-look-yaw={stats.lookYawDeg}
      data-life-people={stats.lifePeople}
      data-life-animals={stats.lifeAnimals}
      data-life-waving={stats.lifeWaving}
      data-life-dodging={stats.lifeDodging}
      data-life-greeting={stats.lifeGreeting}
      data-quest-people={stats.questPeople}
      data-scene-people={stats.scenePeople}
      data-herd-phase={stats.herdPhase}
      data-traffic={stats.traffic}
      data-traffic-kinds={stats.trafficKinds}
      data-traffic-nearest-m={stats.trafficNearestM}
      data-traffic-flashing={stats.trafficFlashing}
      ref={worldRef}
    >
      {/* The test id marks only the 3D canvas; the mini-map draws its own canvas beside it. */}
      <Canvas
        data-testid="game-canvas"
        shadows
        // The toon colours are final; filmic tone mapping would wash them out.
        flat
        dpr={pixelRatio}
        camera={{ near: 0.5, far: 2500, fov: 65 }}
        gl={{ antialias: true }}
      >
        {data && (
          <Scene
            data={data}
            report={setStats}
            target={worldRef}
            positionRef={positionRef}
            passport={audiblePassport}
            onPixelRatio={setPixelRatio}
          />
        )}
      </Canvas>
      <div className="crash-shade" aria-hidden="true" />
      <SimTelemetry target={worldRef} fly={fly} />
      <MiniMapProvider value={miniMap}>
        <Hud stats={stats} fly={fly} />
      </MiniMapProvider>
      {stats.initialized && !stats.ready && !stats.failed && (
        <p
          role="status"
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded bg-white/85 px-5 py-4 text-sm"
        >
          {t('world.loadingTerrain')}
        </p>
      )}
    </div>
  );
}
