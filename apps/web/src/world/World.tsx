import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef, useState } from 'react';
import { t } from '../i18n';
import { loadWorld } from './loader';
import { RoadStreamer, TerrainStreamer } from './streamers';
import { FlyCamera } from './FlyCamera';
import { FpsMeter } from './FpsMeter';
import type { WorldStats } from './FpsMeter';

type Stats = WorldStats & { initialized: boolean };
type Data = Awaited<ReturnType<typeof loadWorld>>;
function Scene({ data, report }: { data: Data; report: (stats: Stats) => void }) {
  const { scene } = useThree();
  const runtime = useRef<{
    roads: RoadStreamer;
    terrain: TerrainStreamer;
    fly: FlyCamera;
    initialized: boolean;
    areaReady: boolean;
    failed: boolean;
    loggedError: boolean;
    elapsed: number;
    frames: number;
  } | null>(null);
  useEffect(() => {
    const roads = new RoadStreamer(data.route);
    const terrain = new TerrainStreamer(data.route, data.index);
    const fly = new FlyCamera(data.route);
    runtime.current = {
      roads,
      terrain,
      fly,
      initialized: false,
      areaReady: false,
      failed: false,
      loggedError: false,
      elapsed: 0,
      frames: 0,
    };
    scene.add(roads.group, terrain.group);
    window.addEventListener('keydown', fly.key);
    return () => {
      window.removeEventListener('keydown', fly.key);
      scene.remove(roads.group, terrain.group);
      roads.dispose();
      terrain.dispose();
      runtime.current = null;
    };
  }, [data, scene]);
  useFrame(({ camera }, dt) => {
    const r = runtime.current;
    if (!r) return;
    // Check the proposed step before moving so even a slow fetch cannot be flown into.
    const nextDistM = r.fly.nextDistance(dt);
    const roadReady = r.roads.update(nextDistM);
    const terrainReady = r.terrain.update(r.fly.distM, nextDistM + 400);
    const failed = Boolean(r.terrain.error);
    if (failed && !r.loggedError) {
      console.error('Terrain streaming failed', r.terrain.error);
      r.loggedError = true;
    }
    const areaReady = roadReady && terrainReady && !failed;
    const changed = areaReady !== r.areaReady || failed !== r.failed;
    r.areaReady = areaReady;
    r.failed = failed;
    r.initialized ||= areaReady;
    r.fly.update(camera, dt, areaReady);
    r.elapsed += dt;
    r.frames++;
    if (r.elapsed >= 1 || changed) {
      report({
        fps: Math.round(r.frames / r.elapsed),
        km: r.fly.distM / 1000,
        roads: r.roads.meshes.size,
        tiles: r.terrain.meshes.size,
        ready: r.areaReady,
        initialized: r.initialized,
        failed: Boolean(r.terrain.error),
      });
      r.elapsed = 0;
      r.frames = 0;
    }
  });
  return null;
}

export function World() {
  const [data, setData] = useState<Data>();
  const [stats, setStats] = useState<Stats>({
    initialized: false,
    fps: 0,
    km: 0,
    roads: 0,
    tiles: 0,
    ready: false,
    failed: false,
  });
  useEffect(() => {
    let active = true;
    void loadWorld()
      .then((loaded) => {
        if (active) setData(loaded);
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
    <div className="h-full w-full" data-world-ready={stats.ready && !stats.failed}>
      <Canvas dpr={[1, 1.5]} camera={{ near: 0.5, far: 2500, fov: 65 }} gl={{ antialias: true }}>
        <color attach="background" args={['#d7e9ed']} />
        <fog attach="fog" args={['#d7e9ed', 700, 1500]} />
        <hemisphereLight args={['#fff5e5', '#81916f', 2]} />
        <directionalLight position={[-300, 800, 200]} intensity={1.5} />
        {data && <Scene data={data} report={setStats} />}
      </Canvas>
      <FpsMeter stats={stats} />
      {stats.initialized && !stats.ready && !stats.failed && (
        <p
          role="status"
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded bg-white/85 px-5 py-4 text-sm"
        >
          {t('world.loadingTerrain')}
        </p>
      )}
      <p className="absolute bottom-3 right-5 rounded bg-white/75 px-3 py-1 text-xs text-slate-700">
        {t('world.attribution')}
      </p>
    </div>
  );
}
