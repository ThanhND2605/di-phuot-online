import { useLocale } from './i18n/locale-store';
import { PrepScreen } from './prep/PrepScreen';
import { PassportProvider, usePassport } from './passport/PassportProvider';
import { TitleActions } from './title/TitleActions';
import { useTitleStore } from './title/title-store';
import { World } from './world/World';

/** Phần nặng của game (three.js, dữ liệu đường, Supabase), tải sau màn mở đầu. */
export default function Game() {
  return (
    <PassportProvider>
      <Screens />
    </PassportProvider>
  );
}

function Screens() {
  useLocale();
  const { sink } = usePassport();
  const titleOpen = useTitleStore((state) => state.open);
  return (
    <>
      <World passport={sink} />
      {/* Chỉ một trong hai màn được giữ bản lưu và tiêu điểm bàn phím tại một thời điểm. */}
      {titleOpen ? <TitleActions /> : <PrepScreen />}
    </>
  );
}
