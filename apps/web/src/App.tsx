import { CharacterGallery } from './prep/CharacterPreview';
import { useLocale } from './i18n/locale-store';
import { PrepScreen } from './prep/PrepScreen';
import { PassportProvider, usePassport } from './passport/PassportProvider';
import { World } from './world/World';

export default function App() {
  if (new URLSearchParams(window.location.search).get('characters') === '1')
    return <CharacterGallery />;
  return (
    <PassportProvider>
      <Game />
    </PassportProvider>
  );
}

function Game() {
  useLocale();
  const { sink } = usePassport();
  return (
    <main className="relative h-full w-full bg-sky-100">
      <World passport={sink} />
      <PrepScreen />
    </main>
  );
}
