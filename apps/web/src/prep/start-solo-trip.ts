import type { FinalizePrepResult, PrepChoice, SeasonId } from '@phuot/shared';
import { savePrepChoice } from '../lib/prep-choice-storage';
import type { SimSession } from '../ride/sim-session';

/** Một chỗ xuất phát chung để màn mở đầu và màn chuẩn bị không đi lệch nhau. */
export function startTrip(
  session: SimSession,
  ensureGuest: () => unknown,
  trip: {
    result: Extract<FinalizePrepResult, { ok: true }>;
    choice: PrepChoice;
    seasonId: SeasonId;
    startClockMin: number;
    realWeather?: boolean;
  },
): void {
  // Chuyến nhóm và link chơi thử không được đổi lựa chọn riêng của người chơi.
  if (session.persistent) savePrepChoice(trip.choice);
  session.startPrepared(trip.result, {
    bikeId: trip.choice.bikeId,
    realWeather: trip.realWeather ?? false,
    seasonId: trip.seasonId,
    // Cả đoàn đi cùng một giờ mặc định nên giờ chọn riêng chỉ dành cho chuyến một mình.
    ...(session.group ? {} : { startClockMin: trip.startClockMin }),
  });
  // Dấu xuất phát đã vào hàng chờ; đăng nhập không được làm chậm chuyến đi hay mất dấu đó.
  void ensureGuest();
}
