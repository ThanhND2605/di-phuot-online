import { useLocale } from './i18n/locale-store';
import { PrepScreen } from './prep/PrepScreen';
import { World } from './world/World';

export default function App() {
  useLocale();
  return (
    <main className="relative h-full w-full bg-sky-100">
      <World />
      <PrepScreen />
    </main>
  );
}
