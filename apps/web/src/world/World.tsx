import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef, useState } from 'react';
import { t } from '../i18n';
import { loadWorld } from './loader';
import { RoadStreamer, TerrainStreamer } from './streamers';
import { FlyCamera } from './FlyCamera';
import { FpsMeter } from './FpsMeter';
import type { WorldStats } from './FpsMeter';

type Data = Awaited<ReturnType<typeof loadWorld>>;
function Scene({ data, report }: { data: Data; report: (stats: WorldStats) => void }) {
  const { scene } = useThree();
  const runtime = useRef<{
    roads: RoadStreamer;
    terrain: TerrainStreamer;
    fly: FlyCamera;
    ready: boolean;
    elapsed: number;
    frames: number;
  } | null>(null);
  useEffect(() => {
    const roads = new RoadStreamer(data.route);
    const terrain = new TerrainStreamer(data.route, data.index);
    const fly = new FlyCamera(data.route);
    runtime.current = { roads, terrain, fly, ready: false, elapsed: 0, frames: 0 };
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
    r.fly.update(camera, dt, r.ready && !r.terrain.error);
    const roadReady = r.roads.update(r.fly.distM);
    const terrainReady = r.terrain.update(r.fly.distM);
    const becameReady = !r.ready && roadReady && terrainReady;
    r.ready ||= becameReady;
    r.elapsed += dt;
    r.frames++;
    if (r.elapsed >= 1 || becameReady) {
      report({
        fps: Math.round(r.frames / r.elapsed),
        km: r.fly.distM / 1000,
        roads: r.roads.meshes.size,
        tiles: r.terrain.meshes.size,
        ready: r.ready,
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
  const [stats, setStats] = useState<WorldStats>({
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
      .catch(() => {
        if (active) setStats((s) => ({ ...s, failed: true }));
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
      <p className="absolute bottom-3 right-5 rounded bg-white/75 px-3 py-1 text-xs text-slate-700">
        {t('world.attribution')}
      </p>
    </div>
  );
}
