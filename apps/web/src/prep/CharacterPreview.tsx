import { useKeepsakeStore } from '../state/keepsake-store';
import { Canvas, useFrame } from '@react-three/fiber';
import { useEffect, useRef, useState } from 'react';
import { Group, NoToneMapping } from 'three';
import {
  DEFAULT_CHARACTER_LOOK,
  HAIR_STYLES,
  HELMET_STYLES,
  type CharacterLook,
} from '@phuot/shared';
import { RiderModel } from '../ride/RiderModel';
import { toonUniforms } from '../look/toon';

type PreviewProps = {
  look: CharacterLook;
  mounted?: boolean;
  keepsakes?: readonly string[];
  yaw?: number;
};

function Figure({
  look,
  keepsakes,
  yaw,
  mounted = true,
  spin = false,
  x = 0,
  y = 0,
}: PreviewProps & { spin?: boolean; x?: number; y?: number }) {
  const root = useRef<Group>(null);
  const model = useRef<RiderModel | null>(null);
  useEffect(() => {
    const parent = root.current;
    if (!parent) return;
    const rider = new RiderModel(undefined, look);
    rider.setKeepsakes(keepsakes ?? []);
    rider.setPose(mounted || keepsakes?.length ? null : 'chu-v', mounted ? 'mounted' : 'standing');
    rider.group.position.set(mounted ? 0 : -0.45, -1.2, 0);
    parent.add(rider.group);
    model.current = rider;
    return () => {
      model.current = null;
      parent.remove(rider.group);
      rider.dispose();
    };
  }, [look, mounted, keepsakes]);
  useFrame(({ clock }, dt) => {
    if (!spin || !root.current) return;
    root.current.rotation.y += Math.min(dt, 0.05) * 0.35;
    toonUniforms.uTime.value = clock.elapsedTime;
    model.current?.animateTravel(0, clock.elapsedTime);
  });
  return (
    <group
      ref={root}
      position={[x, y, 0]}
      rotation={[
        0.12,
        yaw ?? (mounted && look.gender === 'female' && look.helmetId === 'adventure' ? 0.65 : 2.5),
        0,
      ]}
    />
  );
}

function Light() {
  return (
    <>
      <ambientLight intensity={1.5} />
      <directionalLight position={[-3, 6, 8]} intensity={2} />
    </>
  );
}

/** Phóng theo khung mà xe quay ngang vẫn không chạm mép, và bánh xe luôn đứng sát cạnh dưới. */
function FitFrame() {
  useFrame(({ camera, size }) => {
    const zoom = Math.min(size.width / 3.1, size.height / 3.3);
    if (camera.zoom === zoom) return;
    camera.zoom = zoom;
    camera.position.y = size.height / zoom / 2 - 1.4;
    camera.updateProjectionMatrix();
  });
  return null;
}

export function CharacterPreview({
  look,
  mounted = true,
  keepsakes,
  fill = false,
}: PreviewProps & {
  /** Đầy khung cha và phóng theo khung, thay cho khung cao 300 px. */
  fill?: boolean;
}) {
  return (
    <div style={{ width: '100%', height: fill ? '100%' : 300 }}>
      <Canvas
        orthographic
        camera={{ position: [0, 0, 12], zoom: 85 }}
        gl={{ toneMapping: NoToneMapping }}
      >
        <Light />
        {fill && <FitFrame />}
        <Figure look={look} mounted={mounted} keepsakes={keepsakes} spin />
      </Canvas>
    </div>
  );
}

const entries = [
  ...(['male', 'female'] as const).flatMap((gender) =>
    HAIR_STYLES[gender].flatMap((hairId) =>
      [true, false].map((mounted) => ({
        id: `${gender}-${hairId}-${mounted ? 'mounted' : 'standing'}`,
        mounted,
        look: { ...DEFAULT_CHARACTER_LOOK, gender, hairId, helmetId: 'adventure' as const },
      })),
    ),
  ),
  ...HELMET_STYLES.map((helmetId) => ({
    id: `helmet-${helmetId}`,
    mounted: true,
    look: { ...DEFAULT_CHARACTER_LOOK, helmetId },
  })),
];

function Ready({ mark }: { mark: () => void }) {
  const frames = useRef(0);
  useFrame(() => {
    if (++frames.current === 3) mark();
  });
  return null;
}

export function CharacterGallery() {
  const worn = useKeepsakeStore((state) => state.worn);
  const view = new URLSearchParams(window.location.search).get('view');
  const yaw = view === 'rear' ? -0.45 : view === 'front' ? Math.PI + 0.35 : undefined;
  const root = useRef<HTMLDivElement>(null);
  // Nobody moves on the sheet, so once drawn it stops costing anything.
  const [drawn, setDrawn] = useState(false);
  // One context for the whole contact sheet avoids browser WebGL context limits.
  return (
    <div style={{ height: '100vh', overflow: 'auto', background: '#edf2f5' }}>
      <div
        ref={root}
        data-testid="character-gallery"
        style={{ width: 1200, height: 1040, position: 'relative' }}
      >
        <Canvas
          orthographic
          frameloop={drawn ? 'demand' : 'always'}
          camera={{ position: [0, 0, 30], zoom: 80 }}
          gl={{ preserveDrawingBuffer: true, toneMapping: NoToneMapping }}
        >
          <Light />
          {entries.map((entry, i) => (
            <Figure
              key={entry.id}
              {...entry}
              keepsakes={worn}
              yaw={yaw}
              x={((i % 5) - 2) * 3}
              y={(1.5 - Math.floor(i / 5)) * 3.25}
            />
          ))}
          <Ready
            mark={() => {
              root.current
                ?.querySelectorAll('[data-character]')
                .forEach((cell) => cell.setAttribute('data-ready', 'true'));
              setDrawn(true);
            }}
          />
        </Canvas>
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'grid',
            gridTemplateColumns: 'repeat(5, 240px)',
            gridAutoRows: 260,
            pointerEvents: 'none',
          }}
        >
          {entries.map((entry) => (
            <div
              key={entry.id}
              data-testid={entry.id}
              data-character={entry.look.hairId}
              data-gender={entry.look.gender}
              data-mounted={entry.mounted}
              data-ready="false"
              style={{ border: '1px solid #cbd5df', padding: 8, font: '12px monospace' }}
            >
              {entry.id}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
