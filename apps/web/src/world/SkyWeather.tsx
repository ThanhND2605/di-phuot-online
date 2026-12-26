import type { Camera, Scene } from 'three';
import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { overcastLook, RAIN_DROPS, skyAt, skyLookAt, weatherVisual } from '@phuot/shared';
import {
  BoxGeometry,
  Color,
  Fog,
  Group,
  HemisphereLight,
  DirectionalLight,
  SpotLight,
  Object3D,
  InstancedMesh,
  MeshBasicMaterial,
  DynamicDrawUsage,
  Vector3,
} from 'three';
import type { RefObject } from 'react';
import { toonUniforms } from '../look/toon';
import { stepSkyClock } from './sky-clock';
import type { SimSession } from '../ride/sim-session';
import { parseStartHour } from '../ride/start-hour';
import { Backdrop } from './backdrop';
import { SkyDome } from './sky-dome';
import { createSkyPaint, paintSky } from './sky-paint';

/** Lower light would leave flat ground dark and stretch every shadow across the whole view. */
const MIN_LIGHT_ELEVATION_RAD = 0.55;
/** The moon hangs low enough to be seen from behind the bike. */
const MOON_HEIGHT = 0.42;
const HEADLIGHT_CANDELA = 74;
const OVERCAST_FADE_S = 2.5;

interface Source {
  sim: SimSession;
  model: { group: Group };
}

export function SkyWeather({
  source,
  target,
  detail,
}: {
  source: () => Source | undefined;
  detail: () => number;
  target: RefObject<HTMLDivElement | null>;
}) {
  const objects = useMemo(() => createObjects(), []);
  useEffect(
    () => () => {
      objects.dome.dispose();
      objects.backdrop.dispose();
      objects.sun.shadow.dispose();
      objects.rain.geometry.dispose();
      objects.rain.material.dispose();
    },
    [objects],
  );
  useFrame(({ camera, scene }, dt) =>
    updateSky(objects, source, target, camera, scene, dt, detail()),
  );
  return <primitive object={objects.group} />;
}

function createObjects() {
  const group = new Group();
  const paint = createSkyPaint();
  const dome = new SkyDome(paint);
  const backdrop = new Backdrop(paint);
  const ambient = new HemisphereLight();
  const sun = new DirectionalLight();
  sun.shadow.camera.left = sun.shadow.camera.bottom = -70;
  sun.shadow.camera.right = sun.shadow.camera.top = 70;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 600;
  sun.shadow.bias = -0.00008;
  sun.shadow.normalBias = 0.08;
  sun.shadow.camera.updateProjectionMatrix();
  const headlight = new SpotLight('#ffe3a6', HEADLIGHT_CANDELA, 65, 0.46, 0.75, 1.1);
  const aim = new Object3D();
  headlight.target = aim;
  const rain = new InstancedMesh(
    new BoxGeometry(0.025, 0.9, 0.025),
    new MeshBasicMaterial({
      color: '#dbe6f2',
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
    }),
    RAIN_DROPS,
  );
  rain.instanceMatrix.setUsage(DynamicDrawUsage);
  rain.frustumCulled = false;
  rain.visible = false;
  const drop = new Object3D();
  drop.rotation.z = -0.12;
  group.add(dome.group, backdrop.group, ambient, sun, sun.target, headlight, aim, rain);
  return {
    group,
    paint,
    dome,
    backdrop,
    initialClock:
      (parseStartHour(new URLSearchParams(window.location.search).get('hour')) ?? 12) * 60,
    shownClock: undefined as number | undefined,
    /** 0 in clear weather, 1 once the clouds have closed; undefined before the first frame. */
    cover: undefined as number | undefined,
    coverKind: 'rain' as 'fog' | 'rain',
    center: new Vector3(),
    right: new Vector3(),
    up: new Vector3(),
    worldUp: new Vector3(0, 1, 0),
    ambient,
    sun,
    headlight,
    aim,
    rain,
    drop,
    direction: new Vector3(),
    fog: new Fog('#d7e9ed', 700, 1500),
    background: new Color(),
    elapsed: 0,
    telemetry: 0,
  };
}

function smoothstep(from: number, to: number, value: number): number {
  const t = Math.max(0, Math.min(1, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

/** World +X is east, -Z is north, +Y is up. */
function setDirection(target: Vector3, azimuthRad: number, elevationRad: number): Vector3 {
  const flat = Math.cos(elevationRad);
  return target.set(
    Math.sin(azimuthRad) * flat,
    Math.sin(elevationRad),
    -Math.cos(azimuthRad) * flat,
  );
}

function updateSky(
  objects: ReturnType<typeof createObjects>,
  source: () => Source | undefined,
  target: RefObject<HTMLDivElement | null>,
  camera: Camera,
  scene: Scene,
  dt: number,
  detail: number,
) {
  const o = objects;
  const { paint } = o;
  const ride = source();
  const actual = ride?.sim.state.clockMin ?? o.initialClock;
  const shownClock = stepSkyClock(o.shownClock, actual, dt);
  o.shownClock = shownClock;
  const sky = skyAt(shownClock);
  const sim = ride?.sim.weather ?? { raining: false, fog: false };
  const weather = weatherVisual(sim, sky.dayFactor);
  const overcast = sim.fog || sim.raining;
  const step = dt / OVERCAST_FADE_S;
  o.cover =
    o.cover === undefined
      ? Number(overcast)
      : Math.max(0, Math.min(1, o.cover + (overcast ? step : -step)));
  // The clouds that thin out keep the colours of the weather that brought them.
  if (overcast) o.coverKind = sim.fog ? 'fog' : 'rain';
  const clear = skyLookAt(shownClock);
  const look = o.cover > 0 ? overcastLook(clear, o.coverKind, o.cover) : clear;
  paintSky(paint, look, o.cover);
  paint.uTime.value += Math.min(dt, 0.1);
  toonUniforms.uNight.value = look.night;
  toonUniforms.uHaze.value.copy(paint.uHaze.value);
  toonUniforms.uHazeStrength.value = sim.fog ? 0 : 0.6;

  scene.fog = o.fog;
  o.fog.color.copy(paint.uMist.value).convertSRGBToLinear();
  o.fog.near = weather.fogNear;
  o.fog.far = weather.fogFar;
  scene.background = o.background.copy(o.fog.color);
  o.dome.group.position.copy(camera.position);
  o.backdrop.group.position.copy(camera.position);
  setDirection(paint.uSunDir.value, sky.sunAzimuthRad, sky.sunElevationRad);
  const moonlit = sky.sunElevationRad < -0.1;
  setDirection(
    paint.uMoonDir.value,
    sky.sunAzimuthRad + Math.PI,
    Math.max(0.12, -sky.sunElevationRad * MOON_HEIGHT),
  );
  setDirection(
    o.direction,
    sky.sunAzimuthRad + (moonlit ? Math.PI : 0),
    Math.max(MIN_LIGHT_ELEVATION_RAD, Math.abs(sky.sunElevationRad)),
  );
  paint.uLightDir.value.copy(o.direction);
  o.dome.update(paint);
  o.backdrop.update(paint, detail, sim.fog);

  const mapSize = detail < 1 || window.innerWidth < 768 ? 1024 : 2048;
  if (o.sun.shadow.mapSize.x !== mapSize) {
    o.sun.shadow.map?.dispose();
    o.sun.shadow.map = null;
    o.sun.shadow.mapSize.setScalar(mapSize);
  }
  // Keep the shader's shadow count stable across time and weather changes.
  o.sun.castShadow = detail >= 1;
  o.sun.shadow.intensity = overcast ? 0 : 1 - smoothstep(0.3, 0.75, look.night);
  const updateShadow = o.sun.shadow.intensity > 0;
  if (updateShadow && !o.sun.shadow.autoUpdate) o.sun.shadow.needsUpdate = true;
  if (!updateShadow) o.sun.shadow.needsUpdate = false;
  o.sun.shadow.autoUpdate = updateShadow;
  o.center.copy(ride?.model.group.position ?? camera.position);
  if (!ride) {
    camera.getWorldDirection(o.up);
    o.center.addScaledVector(o.up, 40);
  }
  // Snap in light space, not world X/Z: both shadow axes stay fixed while the bike moves.
  o.right.crossVectors(o.worldUp, o.direction).normalize();
  o.up.crossVectors(o.direction, o.right).normalize();
  const texel = 140 / mapSize;
  const x = o.center.dot(o.right),
    y = o.center.dot(o.up);
  o.center.addScaledVector(o.right, Math.round(x / texel) * texel - x);
  o.center.addScaledVector(o.up, Math.round(y / texel) * texel - y);
  o.sun.position.copy(o.center).addScaledVector(o.direction, 300);
  o.sun.target.position.copy(o.center);
  // Sunlight and moonlight come from opposite sides, so the light fades out while they swap.
  o.sun.intensity = look.sunIntensity * smoothstep(0, 0.06, Math.abs(sky.sunElevationRad + 0.1));
  o.sun.color.set(look.sunColor);
  o.ambient.color.set(look.ambientColor);
  o.ambient.groundColor.copy(o.ambient.color).multiplyScalar(0.72);
  o.ambient.intensity = look.ambientIntensity;
  o.headlight.visible = Boolean(ride) && sky.dayFactor < 0.3;
  if (ride && o.headlight.visible) {
    ride.model.group.updateMatrixWorld();
    o.headlight.position.set(0, 1.3, -0.8).applyMatrix4(ride.model.group.matrixWorld);
    o.aim.position.set(0, -0.9, -24).applyMatrix4(ride.model.group.matrixWorld);
  }
  o.rain.visible = weather.rainDrops > 0;
  o.rain.count = weather.rainDrops;
  if (weather.rainDrops) {
    o.elapsed += Math.min(dt, 0.1);
    o.rain.position.copy(camera.position);
    for (let i = 0; i < weather.rainDrops; i++) {
      const y = ((((i * 0.61803398875 * 60 - o.elapsed * 22) % 60) + 60) % 60) - 30;
      o.drop.position.set(
        ((i * 0.754877666 * 60 + o.elapsed * 2.6) % 60) - 30,
        y,
        ((i * 0.569840296 * 60) % 60) - 30,
      );
      o.drop.updateMatrix();
      o.rain.setMatrixAt(i, o.drop.matrix);
    }
    o.rain.instanceMatrix.needsUpdate = true;
  }
  o.telemetry += dt;
  if (target.current && o.telemetry >= 0.1) {
    target.current.dataset.skyClock = shownClock.toFixed(1);
    target.current.dataset.shadows = o.sun.castShadow && o.sun.shadow.intensity > 0 ? 'on' : 'off';
    target.current.dataset.skyDay = sky.dayFactor.toFixed(2);
    target.current.dataset.rainDrops = String(weather.rainDrops);
    target.current.dataset.fogFar = String(weather.fogFar);
    o.telemetry = 0;
  }
}
