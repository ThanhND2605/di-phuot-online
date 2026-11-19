# Thiết kế lưu tiến độ và màn tổng kết (T13)

Phạm vi: chơi một người, một bản lưu duy nhất trong `localStorage`. Chơi nhóm (T14+) không dùng bản lưu này.

Luồng:
- Mở game: nếu có bản lưu hợp lệ **chưa về đích**, màn chuẩn bị hiện "Tiếp tục chuyến đi (km X, Ngày N HH:MM)" và "Đi chuyến mới". Chọn chuyến mới phải xác nhận, rồi xoá bản lưu.
- Bản lưu hỏng, sai phiên bản hoặc đã về đích thì bị bỏ qua, vào màn chuẩn bị bình thường.
- Đang chơi thì tự lưu (mục 3). Tới cuối tuyến (Mèo Vạc) thì game dừng, bản lưu được đánh dấu `finished`, và hiện màn tổng kết.

## 1. Logic thuần (`packages/shared/src/save/`)

Không import React, Three hay DOM. Không đọc `localStorage` ở đây.

### 1.1 Schema bản lưu (`schema.ts`)

```ts
SAVE_VERSION = 1
SAVE_MAX_PENDING_EVENTS = 10

SimStateSchema (strict) = {
  clockMin: số hữu hạn ≥ 0,
  startWeekday: số nguyên 0..6,
  fuelL: số 0..SIM_CONSTANTS.tankL,
  stamina, satiety, hydration: số 0..100,
  bike: (strict) { tyre, brake, chain, oil: số 0..100 },
  faults: mảng FaultId ('flatTyre'|'brakeFade'|'brokenChain'|'overheat'), không trùng,
  moneyVnd: số nguyên ≥ 0,
  rngSeed: số nguyên 0..4294967295,
  odometerM: số hữu hạn ≥ 0,
}
InventorySchema (strict) = object tuỳ chọn, khoá thuộc ItemId
  ('raincoat','patch-kit','tool-kit','fuel-can','water','dry-food','warm-jacket','first-aid','power-bank','camera'),
  giá trị số nguyên ≥ 1
EventStateSchema (strict) = {
  rngSeed: số nguyên 0..4294967295,
  lastEventM: số hữu hạn ≥ 0,
  counts: record<slug, số nguyên ≥ 0>,
  fogSeen: boolean,
}
TripStatsSchema (strict) = {
  startClockMin: số hữu hạn ≥ 0,
  breakdowns: số nguyên ≥ 0,
  playS: số hữu hạn ≥ 0,
  finished: boolean,
}
SaveGameSchema (strict) = {
  version: literal 1,
  savedAt: số nguyên ≥ 0 (epoch ms),
  tripId: chuỗi 1..64 ký tự,
  seed: số nguyên an toàn (Number.isSafeInteger),
  difficultyId: 'relaxed' | 'phuot' | 'real',
  bikeId: slug,
  realWeather: boolean,
  sim: SimStateSchema,
  ride: (strict) { distM: số hữu hạn ≥ 0, lateralM: số hữu hạn },
  inventory: InventorySchema,
  eventState: EventStateSchema,
  pendingEventIds: mảng slug, tối đa SAVE_MAX_PENDING_EVENTS,
  stats: TripStatsSchema,
  sim.clockMin ≥ stats.startClockMin (vi phạm → không hợp lệ)
}
type SaveGame = z.infer<typeof SaveGameSchema>

parseSave(raw: string | null | undefined):
  | { ok: true; save: SaveGame }
  | { ok: false; reason: 'empty' | 'malformed' | 'version' | 'invalid' }
serializeSave(save: SaveGame): string
```

`slug` dùng cùng regex với `route/schema.ts`.

`parseSave` **không bao giờ ném lỗi**:
- `null`, `undefined`, hoặc chuỗi rỗng/chỉ có khoảng trắng → `'empty'`.
- `JSON.parse` lỗi → `'malformed'`.
- Kết quả là object có trường `version` kiểu số nhưng khác `SAVE_VERSION` → `'version'`.
- Mọi trường hợp khác không qua `SaveGameSchema` → `'invalid'`. Bao gồm: không phải object, thiếu `version`, `version` không phải số, thừa trường.

`serializeSave` validate bằng `SaveGameSchema`: sai thì ném `ZodError`, đúng thì trả `JSON.stringify(save)`. Luôn có `parseSave(serializeSave(s))` = `{ ok: true, save: s }` (sâu bằng nhau).

### 1.2 Thống kê chuyến đi (`stats.ts`)

```ts
FINISH_TOLERANCE_M = 5
type TripStats = z.infer<typeof TripStatsSchema>

initTripStats(startClockMin: number): TripStats
countNewFaults(prev: readonly FaultId[], next: readonly FaultId[]): number
recordStep(stats: TripStats, step: { prevFaults: readonly FaultId[]; nextFaults: readonly FaultId[]; playDtS: number }): TripStats
markFinished(stats: TripStats): TripStats
isAtFinish(distM: number, routeLengthM: number): boolean
tripSummary(stats: TripStats, sim: { clockMin: number; odometerM: number; moneyVnd: number }): TripSummary

interface TripSummary {
  distanceKm: number;   // odometerM / 1000, làm tròn 1 chữ số thập phân
  gameMinutes: number;  // sim.clockMin − stats.startClockMin, làm tròn xuống số nguyên
  days: number; hours: number; minutes: number;  // tách gameMinutes: days = ⌊/1440⌋, hours = ⌊(phần dư)/60⌋, minutes = phần dư
  playMinutes: number;  // Math.round(stats.playS / 60)
  breakdowns: number;
  moneyVnd: number;
}
```

- `initTripStats`: trả `{ startClockMin, breakdowns: 0, playS: 0, finished: false }`. `startClockMin` âm hoặc không hữu hạn → `RangeError`.
- `countNewFaults`: số **id khác nhau** có trong `next` mà không có trong `prev`. Lỗi đã có từ trước (còn nguyên hoặc vừa được sửa) không tính. Lỗi bị sửa rồi hỏng lại ở bước sau thì tính thêm lần nữa.
- `recordStep`: trả object **mới**, gồm `breakdowns += countNewFaults(prevFaults, nextFaults)` và `playS += playDtS`. Không sửa đầu vào. `playDtS` âm hoặc không hữu hạn → `RangeError`. Đã `finished` thì vẫn cộng như thường; client tự ngừng gọi.
- `markFinished`: trả object mới với `finished: true`. Gọi lại nhiều lần cho cùng kết quả.
- `isAtFinish`: `distM ≥ routeLengthM − FINISH_TOLERANCE_M`. `routeLengthM` ≤ 0, hoặc bất kỳ đối số nào âm hay không hữu hạn → `RangeError`.
- `tripSummary`: `sim.clockMin < stats.startClockMin` → `RangeError`. Mọi số đầu vào không hữu hạn → `RangeError`.

## 2. Client (`apps/web`)

### 2.1 Lưu trữ (`apps/web/src/lib/save-storage.ts`)

```ts
SAVE_KEY = 'phuot-chibi:save:v1'
loadSave(): ReturnType<typeof parseSave>
writeSave(save: SaveGame): boolean   // false khi localStorage lỗi hoặc không có
clearSave(): boolean
```

Mọi truy cập `localStorage` đều bọc try/catch, kể cả khi chỉ truy cập thuộc tính `window.localStorage`. Bản lưu hỏng thì `loadSave` trả lý do, không tự xoá; chỉ xoá khi người chơi chọn chuyến mới.

### 2.2 Phiên chơi

- `SimSession` thêm:
  - `tripId`, sinh bằng `crypto.randomUUID()` khi bắt đầu chuyến từ màn chuẩn bị.
  - `stats`.
  - `toSave(now: number): SaveGame`.
  - Cách khởi tạo lại từ `SaveGame`.
- Khi nạp bản lưu:
  - Tốc độ về 0.
  - `baseParams` lấy lại từ `bikeId` giống cách màn chuẩn bị đang làm.
  - Thời tiết thật được tải lại nếu `realWeather`.
  - Sự kiện trong `pendingEventIds` hiện lại; sự kiện đang mở lúc lưu nằm đầu danh sách.
- Mỗi lần trạng thái mô phỏng đổi (`commit`, `finish`), gọi `recordStep` với danh sách lỗi trước và sau. `playDtS` chỉ cộng khi không tạm dừng.
- `tripId` thay cho `trip-${seed}` trong `photo-service`.
- **Không đọc và không ghi bản lưu** khi URL có tham số dev (`km`, `fuel`, `difficulty`, `seed`, `fly`, `event`, `hour`, `weather`, `skipPrep`), để test và chơi thử không đụng bản lưu thật.

### 2.3 Khi nào lưu

- Mỗi 30 giây lái thật, tính theo thời gian không tạm dừng.
- Sau khi đóng menu điểm dừng, đi nhanh, ngủ homestay, chọn xong thẻ sự kiện.
- Khi `pagehide` hoặc khi `visibilitychange` sang hidden.
- Khi về đích, với `finished: true`.

Không lưu khi đang ở màn chuẩn bị. Ghi lỗi thì HUD hiện một dòng nhỏ "Chưa lưu được tiến độ", game vẫn chạy.

### 2.4 Về đích và màn tổng kết

- `isAtFinish(ride.distM, route.lengthM)` lần đầu đúng: game dừng (cờ `finished` được tính vào `paused`), `markFinished`, lưu, hiện màn tổng kết.
- Màn tổng kết hiện:
  - quãng đường, thời gian trong game ("N ngày H giờ M phút"), thời gian chơi thật;
  - số lần hỏng xe, tiền còn lại;
  - lưới ảnh của album có `tripId` của chuyến này (bấm vào ảnh để xem lớn; không có ảnh thì hiện một câu gợi ý).
- Nút "Đi chuyến mới": xoá bản lưu rồi tải lại trang vào màn chuẩn bị.
- Mọi chữ hiển thị đặt trong i18n (vi, en).
