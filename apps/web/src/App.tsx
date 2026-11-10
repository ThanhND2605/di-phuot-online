import { Canvas } from '@react-three/fiber';
import { SpinningBox } from './components/SpinningBox';
import { t } from './i18n';

export default function App() {
  return (
    <main className="relative h-full w-full bg-sky-100" data-testid="game-canvas">
      <Canvas camera={{ position: [0, 0, 5] }}>
        <ambientLight intensity={0.7} />
        <directionalLight position={[3, 4, 5]} intensity={1.5} />
        <SpinningBox />
      </Canvas>
      <div className="pointer-events-none absolute top-0 left-0 p-6">
        <h1 className="text-3xl font-bold text-slate-800">{t('app.title')}</h1>
      </div>
    </main>
  );
}
