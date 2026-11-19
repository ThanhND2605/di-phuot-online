# Thiết kế đồng bộ vị trí và vào lại đoàn (T15)

Tiếp nối `docs/multiplayer-design.md` (T14). Phạm vi T15:
- Mỗi máy tự mô phỏng xe của mình, gửi vị trí lên kênh Realtime của phòng, tối đa 5 lần/giây và chỉ khi cần.
- Máy khác nội suy để vẽ bạn bè chạy mượt, có tên trên đầu.
- Cảnh báo khi có người tụt lại quá 2 km.
- Lưu tiến độ chuyến đi nhóm trên từng máy, để tải lại trang thì quay lại đúng chỗ trong đoàn.

Ngoài phạm vi: nút "Tập trung" (để sau MVP), chat và chụp chung (T16).

## 1. Ngân sách tin nhắn

Supabase Free giới hạn số tin Realtime mỗi tháng và mỗi giây; mỗi tin broadcast được tính cho từng người nhận. Gửi đều 5 lần/giây với 4 người là khoảng 80 tin nhận mỗi giây, gần 300 nghìn mỗi giờ. Vì vậy dùng **dead reckoning**:
- Bên nhận tự đoán vị trí theo tốc độ cuối cùng. Bên gửi chỉ gửi khi vị trí thật lệch khỏi vị trí đoán quá ngưỡng, hoặc khi đã im lặng quá lâu.
- Xe chạy đều trên đường cong vẫn trúng dự đoán vì vị trí tính theo quãng đường dọc tuyến (`distM`), không theo toạ độ x/z. Chỉ khi tăng tốc, phanh, đổi làn mới cần gửi.
- Mục tiêu thực tế khoảng 1 tin/giây/người khi chạy và 1 tin/3 giây khi đứng yên.

## 2. Logic thuần (`packages/shared/src/group/`)

Không import React, Three, DOM hay `@supabase/*`.

### 2.1 Gói tin vị trí (`sync.ts`)

```ts
SYNC_MIN_INTERVAL_MS = 200      // trần 5 lần/giây
SYNC_HEARTBEAT_MS = 3000        // im lặng lâu nhất
SYNC_DIST_ERROR_M = 2
SYNC_LATERAL_ERROR_M = 0.3
SYNC_SPEED_ERROR_MPS = 1
SYNC_INTERP_DELAY_MS = 250
SYNC_MAX_EXTRAPOLATE_MS = 4000  // > heartbeat + trễ mạng, để xe chạy đều không bị đứng giữa hai heartbeat
SYNC_TRACK_RESET_MS = 6000      // track im lặng lâu hơn 2 heartbeat là đã chết (người gửi tải lại trang)
SYNC_BUFFER_SIZE = 10

RideSnapshotSchema (strict) = {
  userId: z.uuid(),
  seq: số nguyên ≥ 0,
  distM: số hữu hạn ≥ 0,
  lateralM: số hữu hạn,
  speedMps: số hữu hạn ≥ 0,
  leanRad: số hữu hạn,
}
type RideSnapshot
type RideMotion = Omit<RideSnapshot, 'userId' | 'seq'>

predictDistM(motion: { distM; speedMps }, elapsedMs: number): number
shouldSend(last: { motion: RideMotion; atMs: number } | undefined, current: RideMotion, nowMs: number): boolean
```

- `predictDistM`: `distM + speedMps * SPEED_SCALE * elapsedMs / 1000`. `SPEED_SCALE` lấy từ `ride/motorbike.ts` (cùng hệ số mà `stepRide` dùng để cộng quãng đường). `elapsedMs` âm hoặc không hữu hạn → `RangeError`.
- `shouldSend`, xét theo thứ tự:
  1. `last` undefined → `true`.
  2. `nowMs - last.atMs < SYNC_MIN_INTERVAL_MS` → `false`.
  3. `nowMs - last.atMs ≥ SYNC_HEARTBEAT_MS` → `true`.
  4. `|current.distM − predictDistM(last.motion, nowMs − last.atMs)| > SYNC_DIST_ERROR_M`, hoặc `|Δ lateralM| > SYNC_LATERAL_ERROR_M`, hoặc `|Δ speedMps| > SYNC_SPEED_ERROR_MPS` → `true`.
  5. Còn lại → `false`.
  
  `nowMs < last.atMs` (đồng hồ lùi) coi như vừa gửi: trả `false` cho tới khi vượt `SYNC_MIN_INTERVAL_MS` tính từ `last.atMs`.

### 2.2 Nội suy (`sync.ts`)

```ts
interface TrackSample { atMs: number; seq: number; motion: RideMotion }   // atMs = giờ NHẬN trên máy mình
type Track = readonly TrackSample[]

pushSample(track: Track, sample: TrackSample): Track
sampleTrack(track: Track, nowMs: number): RideMotion | null
```

- Dùng giờ nhận trên máy mình, không dùng giờ máy gửi, để không phụ thuộc lệch đồng hồ giữa các máy.
- `pushSample`: trả mảng **mới**, sắp theo `atMs` tăng dần. Nếu `sample.atMs − atMs lớn nhất trong track > SYNC_TRACK_RESET_MS` thì trả `[sample]` bất kể `seq` (người gửi tải lại trang nên `seq` đếm lại từ 0, mà bên nhận có thể chưa thấy họ rời phòng). Ngược lại bỏ mẫu có `seq` ≤ `seq` lớn nhất đang có (tin đến trễ, đến lặp). Giữ tối đa `SYNC_BUFFER_SIZE` mẫu mới nhất. Không sửa đầu vào.
- `sampleTrack` với `t = nowMs − SYNC_INTERP_DELAY_MS`:
  - Mảng rỗng → `null`.
  - `t` ≤ mẫu đầu → motion mẫu đầu.
  - `t` nằm giữa hai mẫu liên tiếp A, B → nội suy tuyến tính `distM`, `lateralM`, `speedMps`, `leanRad` theo tỉ lệ `(t − A.atMs) / (B.atMs − A.atMs)`. Hai mẫu cùng `atMs` → lấy B.
  - `t` sau mẫu cuối L → ngoại suy: `distM = predictDistM(L.motion, min(t − L.atMs, SYNC_MAX_EXTRAPOLATE_MS))`, các trường khác giữ của L.
  - Kết quả `distM` không bao giờ âm.

### 2.3 Cảnh báo tụt lại (`lag.ts`)

```ts
LAG_WARN_M = 2000
LAG_CLEAR_M = 1800
interface LagInput { userId: string; distM: number }
lagWarnings(me: LagInput, friends: readonly LagInput[], previous: ReadonlySet<string>): Set<string>
```

- Trả tập `userId` đang bị cảnh báo. Có thể chứa `me.userId` (chính mình tụt lại).
- Người dẫn đầu là người có `distM` lớn nhất trong `me` + `friends`.
- Một người (kể cả mình) bị cảnh báo khi `leader − distM > LAG_WARN_M`. Đã nằm trong `previous` thì giữ cảnh báo cho tới khi `leader − distM < LAG_CLEAR_M` (chống nhấp nháy quanh ngưỡng).
- Người dẫn đầu không bao giờ bị cảnh báo. Không có bạn nào → tập rỗng. `userId` trùng nhau trong `friends` → lấy `distM` lớn nhất.

### 2.4 Bản lưu chuyến nhóm (`group-save.ts`)

```ts
GROUP_SAVE_VERSION = 1
GroupSaveSchema (strict) = { version: literal 1, roomCode: RoomCodeSchema, save: SaveGameSchema }
   // thêm ràng buộc: save.seed nằm trong 0..ROOM_SEED_MAX
parseGroupSave(raw): { ok: true; groupSave } | { ok: false; reason: 'empty' | 'malformed' | 'version' | 'invalid' }
serializeGroupSave(groupSave): string
```

Cùng quy tắc với `parseSave`/`serializeSave` ở `save/schema.ts`: không bao giờ ném lỗi khi parse; serialize validate trước rồi `JSON.stringify`.

### 2.5 Vào lại phòng đã xuất phát (`room/room.ts`)

`checkJoin` thêm tham số tuỳ chọn `rejoin?: boolean` trong object đầu vào:
- `rejoin` không có hoặc `false`: giữ nguyên hành vi T14.
- `rejoin: true`: `room` null → `'notFound'`; `status === 'lobby'` → `'notStarted'` (giá trị mới của `JoinCheck`); `status === 'riding'` thì xét tiếp như vào phòng thường (đã có trong `members` → `'ok'`, đủ 10 → `'full'`, còn lại `'ok'`).

## 3. Client (`apps/web`)

### 3.1 Transport và store

- `RoomChannel` thêm `sendRide(snapshot: RideSnapshot): Promise<void>`. `RoomHandlers` thêm `onRide(payload: unknown): void`. Sự kiện broadcast tên `ride`. Transport không validate payload; bên nhận validate.
- Supabase giữ `broadcast.self: true` (T14 cần), nên bên nhận bỏ gói có `userId` của chính mình.
- `joinChannel` thêm tham số `options?: { rejoin?: boolean }` truyền vào `checkJoin`. Lỗi `'notStarted'` ánh xạ thành `RoomError` mới `'notStarted'`.
- `room-store`:
  - Thêm `rejoin(nickname, codeInput)`. Giống `join` nhưng `getRoom` phải trả `riding` (`lobby` → `notStarted`, null → `notFound`), gọi `joinChannel(..., { rejoin: true })`, thành công thì vào thẳng `started`.
  - Thêm `sendRide(snapshot): Promise<boolean>`, chỉ gửi khi đang `started`; lỗi trả `false`, không ném, không đặt `error` (gửi vị trí là việc phụ, lần sau gửi lại).
  - Thêm `onRide(listener): () => void`. Tin `ride` không đi qua state Zustand để tránh render lại React 5 lần/giây.

### 3.2 Đồng bộ trong vòng lặp (`apps/web/src/net/group-ride-sync.ts`)

Lớp `GroupRideSync(store, selfUserId, now = performance.now)`:
- `tick(state: RideState, paused: boolean)`: gọi mỗi khung hình sau khi mô phỏng. Motion gửi đi có `speedMps = 0` khi `paused` (menu, sự kiện, chụp ảnh), để bên nhận không ngoại suy xe đang đứng. Gọi `shouldSend`; gửi thì tăng `seq`.
- Nhận `onRide`: validate bằng `RideSnapshotSchema`, bỏ gói của mình, bỏ `userId` không có trong `members` hiện tại, `pushSample` với giờ nhận.
- `friends(): { userId; nickname; motion }[]` lấy `sampleTrack` cho mọi thành viên đang có mặt; người có track rỗng thì bỏ qua. Thành viên rời phòng thì xoá track.
- `dispose()` huỷ đăng ký.

### 3.3 Hiển thị

- `RiderModel` nhận bảng màu tuỳ chọn. Mỗi bạn có màu riêng lấy ổn định theo `userId` (cùng bạn thì cùng màu trên mọi máy).
- Nhãn tên trên đầu vẽ bằng canvas (nickname là text, không phải HTML), luôn quay về camera.
- Chỉ vẽ bạn trong bán kính 1,5 km theo `distM`. Xa hơn thì ẩn mô hình nhưng vẫn hiện trên mini-map.
- HUD: một dòng cảnh báo từ `lagWarnings`, ví dụ "Lan đang tụt lại 2,3 km" hoặc "Bạn đang tụt lại 2,1 km so với đoàn".
- Mini-map: chấm màu cho từng bạn.
- Telemetry e2e trên `[data-world-ready]`: `data-friends` (số bạn đang vẽ) và `data-friend-km` (`userId:km` cách nhau bằng dấu phẩy, làm tròn 2 chữ số).

### 3.4 Lưu và vào lại chuyến nhóm

- Khoá `localStorage`: `phuot-chibi:group-save:v1`, một slot (chuyến nhóm gần nhất). Đọc, ghi, xoá đều bọc try/catch như `save-storage.ts`.
- Đọc và ghi được khi URL không có tham số dev, **ngoại trừ `net`**, để `?net=local` chơi thử được cả việc vào lại đoàn. Bản lưu chơi một mình vẫn bị chặn với `?net=local` như T14.
- `SimSession`:
  - Khi có `group`, `saveNow` ghi bản lưu nhóm (không đụng bản lưu chơi một mình), cùng các thời điểm lưu như T13.
  - Thêm `resumeGroup(room: Room, save: SaveGame): 'success' | 'unavailable'`. Điều kiện: đang chuẩn bị, `save.seed === room.seed`, `save.difficultyId === room.difficultyId`, chưa `finished`, biết xe. Làm như `resume` của T13 rồi đặt `group`.
- Màn chuẩn bị: có bản lưu nhóm chưa về đích và có transport thì hiện thẻ "Quay lại đoàn ABC234 · km X · Ngày N HH:MM", hai nút:
  - "Quay lại đoàn": gọi `store.rejoin` rồi `session.resumeGroup`.
  - "Bỏ chuyến nhóm": xoá bản lưu nhóm.
  
  Lỗi `notFound` (phòng hết hạn hoặc bị xoá) thì báo và gợi ý bỏ chuyến nhóm.
- Màn tổng kết "Đi chuyến mới" khi đang đi nhóm: xoá bản lưu nhóm, không đụng bản lưu chơi một mình.
