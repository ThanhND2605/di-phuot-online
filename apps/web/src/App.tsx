import { World } from './world/World';
import { t } from './i18n';

export default function App() {
  return (
    <main className="relative h-full w-full bg-sky-100" data-testid="game-canvas">
      <World />
      <div className="pointer-events-none absolute top-0 left-0 p-6">
        <h1 className="text-3xl font-bold text-slate-800">{t('app.title')}</h1>
      </div>
    </main>
  );
}
