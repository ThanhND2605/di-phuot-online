import { SkyWeather } from './SkyWeather';
import type { RefObject } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef, useState } from 'react';
import {
  MAX_STEP_S,
  ReadinessFrontier,
  routeFrameAt,
  routeHeadingAt,
  sampleRouteAt,
  stepRide,
} from '@phuot/shared';
import type {
  DifficultyId,
  DifficultyParams,
  MotorbikeParams,
  RideContext,
  RideState,
  Route,
} from '@phuot/shared';
import type { Camera, Scene as ThreeScene } from 'three';
import { t } from '../i18n';
import { RideKeyboard } from '../ride/input';
import { SimSession } from '../ride/sim-session';
import { Hud, SimTelemetry } from '../hud/Hud';
import { RiderModel } from '../ride/RiderModel';
import { ChaseCamera } from '../ride/ChaseCamera';
import { LookInput } from '../ride/look-around';
import { loadWorld } from './loader';
import { RoadStreamer, TerrainStreamer } from './streamers';
import { SceneryLayer } from './SceneryLayer';
import { WaterLayer } from './WaterLayer';
import { LandmarkLayer, placeLandmarks } from './LandmarkLayer';
import { PoiMarkers } from './PoiMarkers';
import { FlyCamera } from './FlyCamera';
import type { WorldStats } from './FpsMeter';
import { TERRAIN_CARVE } from './terrain-config';

type Stats = WorldStats & {
  initialized: boolean;
  speedKmh: number;
  markers: number;
  drawCalls: number;
  sceneryInstances: number;
  waterPieces: number;
  landmarks: string;
  lookYawDeg: number;
  rideHeadingDeg: number;
};
type Data = Awaited<ReturnType<typeof loadWorld>> & {
  content: Pick<
    typeof import('@phuot/content'),
    'economy' | 'haGiangPois' | 'landmarks' | 'haGiangWater'
  >;
  params: MotorbikeParams;
  difficulties: Record<DifficultyId, DifficultyParams>;
};

class RideSession {
  headingRad = 0;
  readonly keyboard = new RideKeyboard();
  readonly model = new RiderModel();
  readonly chase: ChaseCamera;
  readonly look: LookInput;
  state: RideState;
  readonly sim: SimSession;
  private context: RideContext;
  private route: Route;

  constructor(
    route: Route,
    params: MotorbikeParams,
    difficulties: Data['difficulties'],
    content: Data['content'],
    canvas: HTMLElement,
  ) {
    this.route = route;
    this.look = new LookInput(canvas);
    this.chase = new ChaseCamera(params.maxSpeedMps);
    const km = Number(new URLSearchParams(window.location.search).get('km') ?? 0);
    this.state = {
      distM: Number.isFinite(km) ? Math.max(0, Math.min(route.lengthM, km * 1000)) : 0,
      lateralM: 0,
      speedMps: 0,
      leanRad: 0,
    };
    this.sim = new SimSession(
      params,
      difficulties,
      new URLSearchParams(window.location.search),
      this.state,
      content,
      route,
    );
    this.context = {
      dtS: 0,
      grade: 0,
      curvaturePerM: 0,
      routeLengthM: route.lengthM,
      roadHalfWidthM: TERRAIN_CARVE.halfWidthM - 0.6,
      params: this.sim.params,
    };
  }

  propose(dtS: number) {
    if (this.sim.paused) {
      this.keyboard.release();
      return this.state;
    }
    const frame = routeFrameAt(this.route.points, this.state.distM);
    this.context.dtS = Math.min(dtS, MAX_STEP_S);
    this.context.grade = frame.grade;
    this.context.curvaturePerM = frame.curvaturePerM;
    this.context.params = this.sim.params;
    return stepRide(
      this.state,
      this.sim.steering(this.keyboard.update(this.context.dtS)),
      this.context,
    );
  }

  commit(next: RideState) {
    this.sim.commit(
      this.state,
      next,
      this.context.dtS,
      this.context.grade,
      this.keyboard.input.brake,
    );
    this.state = next;
  }

  draw(camera: Camera, dtS: number, terrain: TerrainStreamer) {
    const point = sampleRouteAt(this.route.points, this.state.distM);
    this.headingRad = routeHeadingAt(this.route.points, this.state.distM);
    point.headingRad = this.headingRad;
    const frame = routeFrameAt(this.route.points, this.state.distM);
    this.model.update(this.state, point, frame.grade);
    this.chase.update(
      camera,
      dtS,
      this.state,
      this.route,
      this.model.group.position,
      terrain.group,
      this.look.update(dtS, this.state.speedMps),
    );
  }

  dispose() {
    this.look.dispose();
    this.keyboard.dispose();
    this.model.dispose();
  }
}

// Keep simulation orchestration outside React; components only mount and draw the runtime.
class WorldRuntime {
  readonly scenery: SceneryLayer;
  readonly water: WaterLayer;
  readonly landmarks: LandmarkLayer;
  readonly markers: PoiMarkers;
  readonly roads: RoadStreamer;
  readonly terrain: TerrainStreamer;
  readonly fly: FlyCamera | undefined;
  readonly ride: RideSession | undefined;
  private initialized = false;
  private areaReady = false;
  private readinessFrontier = new ReadinessFrontier();
  private failed = false;
  private loggedError = false;
  private elapsed = 0;
  private frames = 0;

  constructor(data: Data, scene: ThreeScene, canvas: HTMLElement) {
    this.markers = new PoiMarkers(data.route, data.content.haGiangPois.pois);
    scene.add(this.markers.group);
    this.roads = new RoadStreamer(data.route);
    this.terrain = new TerrainStreamer(data.route, data.index);
    this.water = new WaterLayer(data.content.haGiangWater.rivers);
    scene.add(this.water.group);
    if (new URLSearchParams(window.location.search).get('fly') === '1') {
      this.fly = new FlyCamera(data.route);
      window.addEventListener('keydown', this.fly.key);
    } else {
      this.ride = new RideSession(data.route, data.params, data.difficulties, data.content, canvas);
      scene.add(this.ride.model.group);
    }
    const seed =
      this.ride?.sim.seed ?? Number(new URLSearchParams(window.location.search).get('seed') ?? 1);
    const landmarks = placeLandmarks(data.route, data.content.landmarks);
    this.landmarks = new LandmarkLayer(landmarks);
    this.scenery = new SceneryLayer(
      data.route,
      Number.isSafeInteger(seed) ? seed : 1,
      landmarks.map((l) => ({ x: l.x, z: l.y, radiusM: l.exclusionM })),
    );
    scene.add(this.roads.group, this.terrain.group, this.scenery.group, this.landmarks.group);
  }

  update(camera: Camera, dt: number, report: (stats: Stats) => void, drawCalls: number) {
    const nextRide = this.ride?.propose(dt);
    const distM = this.ride?.state.distM ?? this.fly?.distM ?? 0;
    // Check the proposed step before moving so even a slow fetch cannot be flown into.
    const nextDistM = nextRide?.distM ?? this.fly?.nextDistance(dt) ?? distM;
    const requiredDistM = this.readinessFrontier.require(nextDistM);
    const roadReady = this.roads.update(requiredDistM);
    const terrainReady = this.terrain.update(distM, requiredDistM + 400);
    this.water.update(this.terrain);
    const failed = Boolean(this.terrain.error);
    if (failed && !this.loggedError) {
      console.error('Terrain streaming failed', this.terrain.error);
      this.loggedError = true;
    }
    const areaReady = roadReady && terrainReady && !failed;
    this.readinessFrontier.resolve(areaReady);
    const changed = areaReady !== this.areaReady || failed !== this.failed;
    this.areaReady = areaReady;
    this.failed = failed;
    this.initialized ||= areaReady;
    if (this.ride && nextRide) {
      // Freeze the entire state while streaming; retaining speed avoids repeated hill starts.
      // Discard waiting time, so loading cannot cause a catch-up jump when the chunk arrives.
      if (areaReady) this.ride.commit(nextRide);
      this.ride.draw(camera, Math.min(dt, MAX_STEP_S), this.terrain);
    } else {
      this.fly?.update(camera, dt, areaReady);
    }
    this.scenery.update(this.terrain, camera);
    this.landmarks.update(camera, this.terrain.group);
    this.markers.update(distM, camera, this.terrain.group);
    this.elapsed += dt;
    this.frames++;
    if (this.elapsed >= 1 || changed) {
      report({
        sceneryInstances: this.scenery.count,
        waterPieces: this.water.visible,
        landmarks: this.landmarks.visible.join(','),
        lookYawDeg: Math.round(((this.ride?.look.state.yawRad ?? 0) * 180) / Math.PI),
        rideHeadingDeg: ((this.ride?.headingRad ?? 0) * 180) / Math.PI,
        markers: this.markers.count,
        drawCalls,
        fps: Math.round(this.frames / this.elapsed),
        km: (this.ride?.state.distM ?? this.fly?.distM ?? 0) / 1000,
        speedKmh: Math.round((this.ride?.state.speedMps ?? 0) * 3.6),
        roads: this.roads.meshes.size,
        tiles: this.terrain.meshes.size,
        ready: this.areaReady,
        initialized: this.initialized,
        failed,
      });
      this.elapsed = 0;
      this.frames = 0;
    }
  }

  dispose(scene: ThreeScene) {
    if (this.fly) window.removeEventListener('keydown', this.fly.key);
    if (this.ride) {
      scene.remove(this.ride.model.group);
      this.ride.dispose();
    }
    scene.remove(this.roads.group, this.terrain.group);
    scene.remove(this.scenery.group, this.landmarks.group);
    scene.remove(this.water.group);
    this.water.dispose();
    this.scenery.dispose();
    this.landmarks.dispose();
    scene.remove(this.markers.group);
    this.markers.dispose();
    this.roads.dispose();
    this.terrain.dispose();
  }
}

function Scene({
  data,
  report,
  target,
}: {
  data: Data;
  report: (stats: Stats) => void;
  target: RefObject<HTMLDivElement | null>;
}) {
  const { scene, gl } = useThree();
  const runtime = useRef<WorldRuntime | null>(null);
  useEffect(() => {
    const current = new WorldRuntime(data, scene, gl.domElement);
    runtime.current = current;
    return () => {
      current.dispose(scene);
      runtime.current = null;
    };
  }, [data, scene, gl]);
  useFrame(({ camera, gl }, dt) => {
    runtime.current?.update(camera, dt, report, gl.info.render.calls);
  });
  return (
    <SkyWeather
      source={() => runtime.current?.ride}
      detail={() => runtime.current?.scenery.detail.level ?? 1}
      target={target}
    />
  );
}

export function World() {
  const worldRef = useRef<HTMLDivElement>(null);
  const fly = new URLSearchParams(window.location.search).get('fly') === '1';
  const [data, setData] = useState<Data>();
  const [stats, setStats] = useState<Stats>({
    sceneryInstances: 0,
    waterPieces: 0,
    landmarks: '',
    lookYawDeg: 0,
    rideHeadingDeg: 0,
    markers: 0,
    drawCalls: 0,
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
  return (
    <div
      className="h-full w-full"
      data-world-ready={stats.ready && !stats.failed}
      data-poi-markers={stats.markers}
      data-draw-calls={stats.drawCalls}
      data-ride-speed={stats.speedKmh}
      data-ride-heading={stats.rideHeadingDeg.toFixed(1)}
      data-scenery-instances={stats.sceneryInstances}
      data-water-pieces={stats.waterPieces}
      data-landmarks-visible={stats.landmarks}
      data-look-yaw={stats.lookYawDeg}
      ref={worldRef}
    >
      <Canvas
        shadows
        dpr={[1, 1.5]}
        camera={{ near: 0.5, far: 2500, fov: 65 }}
        gl={{ antialias: true }}
      >
        {data && <Scene data={data} report={setStats} target={worldRef} />}
      </Canvas>
      <SimTelemetry target={worldRef} fly={fly} />
      <Hud stats={stats} fly={fly} />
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
