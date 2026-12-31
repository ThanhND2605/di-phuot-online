import { Component, lazy, Suspense, type ReactNode } from 'react';
import { t } from './i18n';
import { useLocale } from './i18n/locale-store';
import { TitleScreen } from './title/TitleScreen';
import { useTitleStore } from './title/title-store';

const Game = lazy(() => import('./Game'));
const UiPreview = lazy(() =>
  import('./ui/preview/UiPreview').then((module) => ({ default: module.UiPreview })),
);
const CharacterGallery = lazy(() =>
  import('./prep/CharacterPreview').then((module) => ({ default: module.CharacterGallery })),
);

export default function App() {
  const params = new URLSearchParams(window.location.search);
  if (params.get('characters') === '1')
    return (
      <Suspense>
        <CharacterGallery />
      </Suspense>
    );
  if (params.get('ui') === '1')
    return (
      <Suspense>
        <UiPreview />
      </Suspense>
    );
  return (
    <main className="relative h-full w-full bg-sky-100">
      <TitleGate />
      <LoadGuard>
        <Suspense>
          <Game />
        </Suspense>
      </LoadGuard>
    </main>
  );
}

function TitleGate() {
  useLocale();
  return useTitleStore((state) => state.open) ? <TitleScreen /> : null;
}

/** Game giờ là gói tải sau nên có thể rớt mạng giữa chừng; báo lỗi thay vì để màn hình trống. */
class LoadGuard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    // Nửa nặng đã bị gỡ: để nguyên các cờ này thì màn mở đầu đứng im chờ một hộp không bao giờ mở.
    useTitleStore.setState({
      failed: true,
      attached: false,
      passportOpen: false,
      journalOpen: false,
    });
  }
  render() {
    if (!this.state.failed) return this.props.children;
    // Màn mở đầu tự hiện lỗi và nút thử lại của nó.
    if (useTitleStore.getState().open) return null;
    return (
      <p role="alert" className="absolute inset-0 m-auto h-fit w-fit rounded bg-white p-5">
        {t('title.failed')}
      </p>
    );
  }
}
