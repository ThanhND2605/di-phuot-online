import { useEffect, useState, useSyncExternalStore } from 'react';
import {
  bikes,
  difficulties,
  items,
  maintenanceVnd,
  packLimits,
  quickStartPreset,
} from '@phuot/content';
import { quickStart, type FinishedTrip } from '@phuot/shared';
import { loadPrepChoice } from '../lib/prep-choice-storage';
import { getRoomStore, groupAvailable } from '../net/room-client';
import { usePassport } from '../passport/PassportProvider';
import { PassportScreen } from '../passport/PassportScreen';
import { startTrip } from '../prep/start-solo-trip';
import { TripBook } from '../journal/TripBook';
import { useGameStore } from '../state/game-store';
import { refreshTrips, refuseTrip, useTitleStore } from './title-store';

const prepare = (seed: number) =>
  quickStart({
    last: loadPrepChoice(),
    preset: quickStartPreset,
    seed,
    startWeekday: 6,
    difficulties,
    bikes,
    catalog: items,
    limits: packLimits,
    maintenancePrices: maintenanceVnd,
  });

/**
 * Nửa nặng của màn mở đầu, tải sau: nhận việc người chơi đã bấm và làm khi thế giới 3D sẵn sàng.
 * Tách ra để cảnh núi và các nút hiện ngay, không phải chờ three.js và dữ liệu đường.
 */
export function TitleActions() {
  const { passport, account, catalog } = usePassport();
  const session = useGameStore((state) => state?.session);
  const action = useTitleStore((state) => state.action);
  const worldReady = useTitleStore((state) => state.worldReady);
  const journalOpen = useTitleStore((state) => state.journalOpen);
  const archivedTrips = useTitleStore((state) => state.archivedTrips);
  const passportOpen = useTitleStore((state) => state.passportOpen);
  const roomStatus = useSyncExternalStore(
    (notify) => getRoomStore()?.subscribe(notify) ?? (() => {}),
    () => getRoomStore()?.getState().status ?? 'idle',
  );
  useEffect(() => {
    const { difficultyId, bikeId } = prepare(0).choice;
    useTitleStore.setState({
      attached: true,
      friends: groupAvailable(),
      plan: { difficultyId, bikeId },
    });
  }, []);
  useEffect(() => {
    if (action === 'lobby' && !groupAvailable()) {
      // Bấm trước khi biết không có máy chủ: ở lại đây, lời báo hiện ngay trên màn này.
      useTitleStore.setState({ action: null });
      return;
    }
    if (!action || !session) return;
    refreshTrips();
    const { action: current, save, seasonId, clockMin } = useTitleStore.getState();
    // Bản lưu đã đổi từ lúc bấm nên việc này bị bỏ; màn mở đầu đang hiện chuyến vừa thấy.
    if (current !== action) return;
    const ensureGuest = () => account.getState().ensureGuest();
    if (action === 'prepare' || action === 'lobby') {
      useTitleStore.setState({
        open: false,
        action: null,
        entry: action === 'lobby' ? 'lobby' : 'steps',
      });
    } else if (action === 'resume' && save) {
      // Mở lại trước rồi mới tải địa hình: chuyến cũ dừng ở chỗ khác với điểm xuất phát.
      if (session.resume(save) === 'unavailable') {
        refuseTrip();
        return;
      }
      void ensureGuest();
      useTitleStore.setState({ open: false, action: null });
    } else if (action === 'go' && worldReady) {
      // Chờ địa hình xong mới mở màn, để người chơi thấy con đường chứ không thấy khoảng trống.
      const { result, choice } = prepare(session.seed);
      startTrip(session, ensureGuest, { result, choice, seasonId, startClockMin: clockMin });
      useTitleStore.setState({ open: false, action: null });
    }
  }, [action, session, worldReady, account]);
  if (journalOpen && archivedTrips.length) return <SavedJournals trips={archivedTrips} />;
  if (!passportOpen) return null;
  return (
    <PassportScreen
      passport={passport}
      account={account}
      catalog={catalog}
      canSwitchAccount={Boolean(session?.preparing) && roomStatus === 'idle'}
      onClose={() => useTitleStore.setState({ passportOpen: false, focus: 'passport' })}
    />
  );
}

function closeJournal() {
  useTitleStore.setState({ journalOpen: false, focus: 'journal' });
}

function SavedJournals({ trips }: { trips: FinishedTrip[] }) {
  const [tripIndex, setTripIndex] = useState(0);
  const trip = trips[Math.min(tripIndex, trips.length - 1)]!;
  return (
    <TripBook
      trip={trip}
      albumId={trip.tripId}
      onClose={closeJournal}
      previousTrip={
        tripIndex < trips.length - 1 ? () => setTripIndex((index) => index + 1) : undefined
      }
      nextTrip={tripIndex > 0 ? () => setTripIndex((index) => index - 1) : undefined}
      tripPosition={`${tripIndex + 1} / ${trips.length}`}
    />
  );
}
