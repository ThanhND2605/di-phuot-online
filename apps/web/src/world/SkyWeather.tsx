import type { Camera, Scene } from 'three';
import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { RAIN_DROPS, skyAt, weatherVisual } from '@phuot/shared';
import { Sky } from 'three/addons/objects/Sky.js';
import {
  BoxGeometry,
  CanvasTexture,
  CircleGeometry,
  PlaneGeometry,
  Mesh,
  AdditiveBlending,
  BufferGeometry,
  Float32BufferAttribute,
  Color,
  Fog,
  Group,
  HemisphereLight,
  DirectionalLight,
  SpotLight,
  Object3D,
  Points,
  PointsMaterial,
  InstancedMesh,
  MeshBasicMaterial,
  DynamicDrawUsage,
  Vector3,
} from 'three';
import type { RefObject } from 'react';
import { stepSkyClock } from './sky-clock';
import type { SimSession } from '../ride/sim-session';
import { parseStartHour } from '../ride/start-hour';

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
      objects.disc.geometry.dispose();
      objects.disc.material.dispose();
      objects.halo.geometry.dispose();
      objects.halo.material.map?.dispose();
      objects.halo.material.dispose();
      objects.sun.shadow.dispose();
      objects.sky.geometry.dispose();
      objects.sky.material.dispose();
      objects.stars.geometry.dispose();
      objects.stars.material.dispose();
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
  const sky = new Sky();
  sky.scale.setScalar(2000);
  sky.material.transparent = true;
  sky.material.depthWrite = false;
  // The physical sky shader otherwise remains bright after sunset.
  sky.material.uniforms.fade = { value: 1 };
  sky.material.uniforms.twilight = { value: 0 };
  sky.material.uniforms.horizon = { value: new Color() };
  sky.material.fragmentShader =
    'uniform float fade; uniform float twilight; uniform vec3 horizon;\n' +
    sky.material.fragmentShader.replace(
      'gl_FragColor = vec4( retColor, 1.0 );',
      'gl_FragColor = vec4(mix(retColor, horizon, max(twilight, 1.0 - smoothstep(0.0, 0.6, abs(direction.y)))), mix(fade, 0.9, twilight));',
    );
  // Separate geometry gives the chibi sun a crisp rim independent of atmospheric scattering.
  sky.material.fragmentShader = sky.material.fragmentShader.replace(
    'L0 += ( vSunE * 19000.0 * Fex ) * sundisk;',
    '',
  );
  sky.renderOrder = -2;
  const disc = new Mesh(
    new CircleGeometry(1800 * Math.tan((1.4 * Math.PI) / 180), 64),
    new MeshBasicMaterial({ fog: false, transparent: true, depthWrite: false, toneMapped: false }),
  );
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const context = canvas.getContext('2d')!;
  const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, 'rgba(255,255,255,0.65)');
  gradient.addColorStop(0.23, 'rgba(255,255,255,0.3)');
  gradient.addColorStop(0.55, 'rgba(255,255,255,0.08)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);
  const halo = new Mesh(
    new PlaneGeometry(380, 380),
    new MeshBasicMaterial({
      map: new CanvasTexture(canvas),
      fog: false,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      toneMapped: false,
    }),
  );
  halo.renderOrder = -1;
  const starsGeometry = new BufferGeometry();
  const positions = new Float32Array(2400 * 3);
  for (let i = 0; i < 2400; i++) {
    const y = (i + 0.5) / 2400;
    const azimuth = i * 2.399963229728653;
    const radius = Math.sqrt(1 - y * y);
    positions.set(
      [Math.cos(azimuth) * radius * 1800, y * 1800, Math.sin(azimuth) * radius * 1800],
      i * 3,
    );
  }
  starsGeometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  const stars = new Points(
    starsGeometry,
    new PointsMaterial({
      color: '#dce8ff',
      size: 2,
      sizeAttenuation: false,
      transparent: true,
      depthWrite: false,
      fog: false,
    }),
  );
  const ambient = new HemisphereLight('#fff5e5', '#81916f');
  const sun = new DirectionalLight();
  sun.shadow.camera.left = sun.shadow.camera.bottom = -70;
  sun.shadow.camera.right = sun.shadow.camera.top = 70;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 600;
  sun.shadow.bias = -0.00008;
  sun.shadow.normalBias = 0.08;
  sun.shadow.camera.updateProjectionMatrix();
  const headlight = new SpotLight('#fff1c9', 180, 65, 0.48, 0.65, 1);
  const aim = new Object3D();
  headlight.target = aim;
  const rain = new InstancedMesh(
    new BoxGeometry(0.025, 0.9, 0.025),
    new MeshBasicMaterial({
      color: '#d4e8ef',
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    }),
    RAIN_DROPS,
  );
  rain.instanceMatrix.setUsage(DynamicDrawUsage);
  rain.frustumCulled = false;
  rain.visible = false;
  const drop = new Object3D();
  drop.rotation.z = -0.12;
  group.add(sky, disc, halo, stars, ambient, sun, sun.target, headlight, aim, rain);
  return {
    group,
    disc,
    halo,
    initialClock:
      (parseStartHour(new URLSearchParams(window.location.search).get('hour')) ?? 12) * 60,
    shownClock: undefined as number | undefined,
    center: new Vector3(),
    right: new Vector3(),
    up: new Vector3(),
    worldUp: new Vector3(0, 1, 0),
    skyTint: new Color(),
    sky,
    stars,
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

function updateSky(
  objects: ReturnType<typeof createObjects>,
  source: () => Source | undefined,
  target: RefObject<HTMLDivElement | null>,
  camera: Camera,
  scene: Scene,
  dt: number,
  detail: number,
) {
  const ride = source();
  const actual = ride?.sim.state.clockMin ?? objects.initialClock;
  const shownClock = stepSkyClock(objects.shownClock, actual, dt);
  objects.shownClock = shownClock;
  const sky = skyAt(shownClock);
  const weather = weatherVisual(ride?.sim.weather ?? { raining: false, fog: false }, sky.dayFactor);
  const overcast = Boolean(ride?.sim.weather.fog || ride?.sim.weather.raining);
  const o = objects;
  scene.background = o.background.set(sky.skyColor);
  scene.fog = o.fog;
  o.fog.color.set(sky.fogColor);
  if (overcast) {
    o.fog.color.set('#d9dcd8').multiplyScalar(0.06 + 0.94 * sky.dayFactor);
    o.background.copy(o.fog.color);
  }
  o.fog.near = weather.fogNear;
  o.fog.far = weather.fogFar;
  o.sky.position.copy(camera.position);
  o.stars.position.copy(camera.position);
  // World +X is east, -Z is north, +Y is up.
  o.direction.set(
    Math.sin(sky.sunAzimuthRad) * Math.cos(sky.sunElevationRad),
    Math.sin(sky.sunElevationRad),
    -Math.cos(sky.sunAzimuthRad) * Math.cos(sky.sunElevationRad),
  );
  o.sky.material.uniforms.sunPosition!.value.copy(o.direction);
  o.sky.material.uniforms.fade!.value = sky.dayFactor;
  o.sky.material.uniforms.twilight!.value = Math.max(0, 1 - Math.abs(sky.sunElevationRad) / 0.15);
  o.sky.material.uniforms.horizon!.value.set(sky.horizonColor);
  // An opaque cloud ceiling must match the fog instead of exposing the blue sky dome.
  o.sky.visible = sky.dayFactor > 0 && !overcast;
  o.stars.material.opacity = sky.starsOpacity ** 3;
  o.stars.visible = sky.starsOpacity > 0 && !overcast;
  o.disc.position.copy(camera.position).addScaledVector(o.direction, 1800);
  o.halo.position.copy(o.disc.position);
  o.disc.quaternion.copy(camera.quaternion);
  o.halo.quaternion.copy(camera.quaternion);
  o.disc.visible = o.halo.visible = !overcast && sky.sunDiscOpacity > 0;
  o.disc.material.color.set(sky.sunColor);
  o.halo.material.color.copy(o.disc.material.color);
  o.disc.material.opacity = o.halo.material.opacity = sky.sunDiscOpacity;
  const mapSize = detail < 1 || window.innerWidth < 768 ? 1024 : 2048;
  if (o.sun.shadow.mapSize.x !== mapSize) {
    o.sun.shadow.map?.dispose();
    o.sun.shadow.map = null;
    o.sun.shadow.mapSize.setScalar(mapSize);
  }
  // Keep the shader's shadow count stable across time and weather changes.
  o.sun.castShadow = detail >= 1;
  o.sun.shadow.intensity = overcast ? 0 : sky.shadowStrength;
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
  o.sun.intensity = sky.sunIntensity;
  o.sun.color.set(sky.sunColor);
  o.ambient.color.set('#fff5e5').lerp(o.skyTint.set(sky.skyColor), 0.35);
  o.ambient.intensity = sky.ambientIntensity;
  o.headlight.visible = Boolean(ride) && sky.dayFactor < 0.3;
  if (ride && o.headlight.visible) {
    ride.model.group.updateMatrixWorld();
    o.headlight.position.set(0, 1.3, -0.8).applyMatrix4(ride.model.group.matrixWorld);
    o.aim.position.set(0, -0.5, -60).applyMatrix4(ride.model.group.matrixWorld);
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
