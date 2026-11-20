# T16: Chat và chụp ảnh nhóm

Phạm vi: chat chữ và emoji nhanh trong đoàn (phòng chờ và lúc đang đi), cùng nút "Chụp chung" của chủ phòng có đếm ngược 3 giây.

Quyết định của người dùng (2026-11-19):
- Chat **không lưu**. Tin gửi qua Realtime Broadcast trên kênh phòng sẵn có, chỉ giữ trong bộ nhớ của phiên (50 tin gần nhất). Tải lại trang thì mất tin cũ. Không có migration.
- Ảnh nhóm do **mỗi máy tự chụp cùng lúc**. Dáng của từng người được đồng bộ để ai cũng thấy bạn mình tạo dáng. Không dùng Storage.

Ngoài phạm vi: lưu lịch sử chat, kiểm duyệt nội dung, bong bóng chat trên đầu nhân vật, ảnh chung tải lên mạng.

## 1. Ngân sách tin nhắn

- Chat: mỗi người tối đa 5 tin trong 10 giây (chặn ở máy gửi).
- Chụp chung: chủ phòng tối đa 1 lần mỗi 10 giây.
- Dáng: gửi khi đổi dáng, khi vào hoặc thoát chế độ chụp, và nhắc lại mỗi 3 giây khi đang ở chế độ chụp, để người đến gần sau vẫn thấy.
- So với vị trí (≤ 5 lần/giây), phần này không đáng kể.

## 2. Logic thuần (`packages/shared/src/group/`)

### 2.1 Chat (`chat.ts`)

```ts
CHAT_MAX_CHARS = 120          // đếm theo code point (Array.from), để emoji tính là 1
CHAT_HISTORY_SIZE = 50
CHAT_RATE_LIMIT = 5           // tin
CHAT_RATE_WINDOW_MS = 10000

ChatMessageSchema (strict) = {
  id: z.uuid(),               // máy gửi tạo bằng crypto.randomUUID(); dùng để bỏ tin trùng (self echo)
  userId: z.uuid(),
  text: string 1..CHAT_MAX_CHARS code point, đã chuẩn hoá (normalizeChatText(text) === text)
}
type ChatMessage

normalizeChatText(raw: string): string | null
appendChat(history: readonly ChatEntry[], entry: ChatEntry): readonly ChatEntry[]
canSendChat(sentAtMs: readonly number[], nowMs: number): boolean
```

- `normalizeChatText`:
  - Đổi xuống dòng, tab và mọi khoảng trắng (`\s`) thành dấu cách.
  - Bỏ các ký tự điều khiển còn lại (`\p{Cc}`) và ký tự định dạng vô hình `\p{Cf}`, **trừ** ZWJ U+200D và variation selector U+FE0F để giữ nguyên emoji ghép.
  - Gộp các khoảng trắng liên tiếp thành một dấu cách, rồi trim.
  - Cắt còn tối đa `CHAT_MAX_CHARS` code point, rồi trim lại.
  - Kết quả rỗng thì trả `null`.
- `ChatEntry = ChatMessage & { nickname: string; atMs: number; self: boolean }`. `atMs` là giờ **nhận** trên máy mình.
- `appendChat`: trả mảng **mới**. Bỏ entry nếu `id` đã có. Giữ `CHAT_HISTORY_SIZE` entry mới nhất theo thứ tự nhận. Không sửa đầu vào.
- `canSendChat`: đếm các mốc nằm trong `(nowMs − CHAT_RATE_WINDOW_MS, nowMs]`. Nếu ít hơn `CHAT_RATE_LIMIT` thì `true`. Mốc ở tương lai (đồng hồ lùi) vẫn tính là trong cửa sổ.
- Danh sách emoji nhanh là nội dung: `packages/content/src/chat.ts` export `quickReactions = ['👍', '⛽', '📸', '🛑', '😴']`. Bấm emoji nhanh chính là gửi một tin chat có text là emoji đó.

### 2.2 Chụp chung (`group-photo.ts`)

```ts
GROUP_PHOTO_RADIUS_M = 60
GROUP_PHOTO_COUNTDOWN_MS = 3000
GROUP_PHOTO_COOLDOWN_MS = 10000
POSE_REPEAT_MS = 3000

GROUP_PHOTO_POSING_TIMEOUT_MS = 60000

GroupPhotoSchema (strict) = { id: z.uuid(), userId: z.uuid(), action: 'open' | 'shoot' | 'cancel' } // userId là người bấm
PoseSignalSchema (strict) = { userId: z.uuid(), poseId: slug | null, readyFor: z.uuid() | null }
// poseId null = đã thoát chế độ chụp; readyFor = id phiên tạo dáng mà người này đã bấm "Sẵn sàng", null = chưa

GroupPhotoPhase =
  | { kind: 'idle' }
  | { kind: 'posing'; id: string; openedAtMs: number }
  | { kind: 'countdown'; id: string; startedAtMs: number }

groupPhotoStep(phase, event, nowMs): { phase: GroupPhotoPhase; capture: boolean }
// event = { type: 'open' | 'shoot' | 'cancel'; id: string } | { type: 'tick' }
groupPhotoPoseLocked(phase, ready: boolean): boolean
groupPhotoReadyCount(memberIds: string[], hostId: string, readyFor: ReadonlyMap<string, string>, sessionId: string): { ready: number; total: number }

groupPhotoJoin(input: {
  selfUserId: string; hostId: string; senderId: string;
  selfDistM: number; hostDistM: number | undefined;   // undefined = chưa có vị trí của chủ phòng
  busy: boolean;                                       // đang ở màn chuẩn bị, menu điểm dừng, thẻ sự kiện, balo hoặc đã về đích
}): 'join' | 'notHost' | 'busy' | 'tooFar'

countdownSeconds(startedAtMs: number, nowMs: number): number   // 3, 2, 1, rồi 0 = chụp
```

- `groupPhotoJoin`, xét theo thứ tự:
  1. `senderId !== hostId` thì `'notHost'` (tin giả hoặc tin cũ, bỏ qua).
  2. `busy` thì `'busy'`.
  3. Chính mình là chủ phòng thì `'join'`.
  4. `hostDistM` undefined, hoặc `|selfDistM − hostDistM| > GROUP_PHOTO_RADIUS_M`, thì `'tooFar'`. Đúng 60 m vẫn là `'join'`.
  5. Còn lại thì `'join'`.
- `countdownSeconds`: `max(0, ceil((startedAtMs + GROUP_PHOTO_COUNTDOWN_MS − nowMs) / 1000))`. Đồng hồ lùi (`nowMs < startedAtMs`) thì trả 3.
- Đếm ngược tính từ lúc **nhận** tin trên từng máy. Độ trễ mạng chỉ khoảng trăm mili giây nên chấp nhận được, khỏi phải đồng bộ đồng hồ.

**Phiên tạo dáng (quyết định của người dùng 2026-11-20).** Chụp nhóm có hai bước để dáng của mọi người đến nơi trước khi chụp: chủ phòng mở phiên, mọi người tạo dáng và bấm "Sẵn sàng", rồi chủ phòng bấm "Chụp" (lúc nào cũng được, kể cả chưa đủ người sẵn sàng).

- `groupPhotoStep` (hàm thuần, không phụ thuộc thứ tự tin):
  - `idle` + `open(id)` → `posing(id, now)`.
  - `posing(A)` + `open(B)`, B ≠ A → `posing(B, now)` (tin huỷ A bị rơi). `open(A)` lặp lại thì giữ nguyên, không đặt lại `openedAtMs`.
  - `idle` hoặc `posing(bất kỳ)` + `shoot(id)` → `countdown(id, now)`. Máy lỡ mất tin `open` vẫn vào thẳng đếm ngược.
  - `posing(A)` + `cancel(A)` → `idle`. `cancel` của id khác thì bỏ qua.
  - `countdown` bỏ qua mọi `open`/`shoot`/`cancel` cho tới khi chụp xong.
  - `tick`: `posing` mà `now − openedAtMs ≥ GROUP_PHOTO_POSING_TIMEOUT_MS` → `idle`. `countdown` mà `countdownSeconds(...) === 0` → `idle` với `capture: true` (đúng một lần). Còn lại giữ nguyên, `capture: false`.
  - Đồng hồ lùi không được làm phiên hết hạn sớm hay kéo dài đếm ngược.
- `groupPhotoPoseLocked(phase, ready)`: `true` khi `ready` và phase là `posing` hoặc `countdown`. Người chưa sẵn sàng vẫn đổi dáng được, kể cả lúc đếm ngược.
- Bỏ "Sẵn sàng" chỉ được khi phase là `posing`. Bấm "Sẵn sàng" cũng chỉ được khi `posing` và đang có dáng.
- `groupPhotoReadyCount`: `total` = số thành viên trừ chủ phòng; `ready` = số người trong đó có `readyFor === sessionId`. Người không còn trong `memberIds` không được đếm.

## 3. Web

### 3.1 Kênh phòng (`room-transport.ts`, `lib/supabase.ts`)

- Thêm sự kiện broadcast `'signal'` với payload `{ kind: 'chat' | 'photo' | 'pose', data: unknown }`. Đi chung một event để transport không phải biết từng loại.
- `RoomChannel.sendSignal?(kind, data): Promise<void>`. Lỗi gửi thì ném `RoomTransportError('network')`, giống `sendRide`.
- `RoomHandlers.onSignal?(kind, data)`.
  - Transport chỉ kiểm tra `kind` thuộc 3 loại trên. Payload không đúng hình dạng `{kind, data}` thì bỏ.
  - Không validate `data`, việc đó để lớp trên làm.
  - Có self echo (`self: true`, local transport cũng tự gửi lại cho mình).
- Local transport (`?net=local`) làm y như vậy qua BroadcastChannel.
- `room-store`:
  - `sendSignal(kind, data): Promise<boolean>`. Gửi được ở trạng thái `lobby` **và** `started` (chat dùng được ở phòng chờ). Trạng thái khác, hoặc kênh không hỗ trợ, thì trả `false`.
  - `onSignal(listener): () => void`. Listener của phòng cũ không nhận tin của phòng mới (dùng generation token như `onRide`).

### 3.2 `net/chat-store.ts` (vanilla Zustand)

- `createChatStore(roomStore, { now, randomUUID })` giữ state `{ messages: ChatEntry[]; unread: number; open: boolean }` cùng các hàm `send(text)`, `setOpen(open)` và `dispose()`.
- Nhận tin:
  - Parse bằng `ChatMessageSchema`.
  - Chỉ nhận khi `userId` đang có trong `members` của phòng. Lấy nickname từ `members`, **không** lấy từ payload.
  - Tin sai thì bỏ, không ném lỗi.
  - Nhận rồi thì `appendChat`. Khi `open === false` và tin không phải của mình thì `unread += 1`. `setOpen(true)` đặt `unread = 0`.
- `send(text)`:
  - Trả `'empty' | 'rateLimited' | 'sent' | 'failed'`.
  - Chuẩn hoá text trước, rồi kiểm tra `canSendChat`.
  - Thêm ngay vào `messages` như tin của mình, không chờ echo; echo về sau sẽ bị bỏ vì trùng `id`.
  - Gửi thất bại thì trả `'failed'`, tin vẫn nằm trong danh sách nhưng có cờ `failed: true`.
- Rời phòng (status về `idle`) hoặc đổi phòng thì xoá sạch tin và `unread`.

### 3.3 `net/group-photo.ts`

- `createGroupPhoto(roomStore, session-like, { now, randomUUID, syncFriends })` giữ state `{ phase: GroupPhotoPhase; countdown: { id; startedAtMs } | undefined; ready: boolean; readyCount: { ready; total } | undefined; notice: 'tooFar' | 'busy' | undefined; cooldownUntilMs }`. `countdown` suy ra từ `phase` để HUD cũ vẫn đọc được; `readyCount` chỉ có ở máy chủ phòng khi đang `posing`.
- Chủ phòng:
  - `open()`: chỉ khi là chủ phòng, phase `idle` và hết cooldown. Gửi `{kind: 'photo', data: {id: mới, userId, action: 'open'}}`. Gửi thất bại thì trả `false`, không đổi gì.
  - `shoot()`: chỉ khi phase `posing`. Gửi `action: 'shoot'` với id của phiên. Thành công thì đặt cooldown (`GROUP_PHOTO_COOLDOWN_MS` tính từ lúc bấm chụp). Thất bại thì trả `false`, không đặt cooldown, phiên vẫn `posing`.
  - `cancel()`: chỉ khi phase `posing`. Gửi `action: 'cancel'`.
  - Phase của chính chủ phòng chỉ đổi khi nhận echo (self echo), giống mọi máy khác.
- Thành viên: `setReady(ready): boolean`. Trả `false` khi không được phép (xem `groupPhotoStep`/khoá ở §2.2). Đổi `ready` thì gửi tin dáng ngay (`readyFor` = id phiên hoặc `null`), không chờ chu kỳ nhắc lại. Phase về `idle` thì `ready` tự về `false`.
- `poseLocked(): boolean` = `groupPhotoPoseLocked(phase, ready)`. **Mọi** đường đổi dáng (nút trong panel, phím `1`–`4`) phải kiểm tra hàm này và bỏ qua khi khoá.
- API cho UI: `getState()`, `open()`, `shoot()`, `cancel()`, `setReady()`, `poseLocked()`, `tick(): 'capture' | undefined` (gọi mỗi frame; chạy `groupPhotoStep(tick)`, trả `'capture'` đúng một lần khi đếm về 0, đồng thời nhắc lại dáng), `poses()`, `dispose()`.
- Nhận `'photo'`:
  - Validate schema. Người gửi phải là chủ phòng hiện tại (`groupPhotoJoin` trả `'notHost'` thì bỏ).
  - Tin `shoot` có `id` trùng với lần chụp gần nhất (echo đến muộn sau khi đã chụp) thì bỏ qua.
  - `open`, hoặc `shoot` khi máy này chưa ở trong phiên đó: gọi `groupPhotoJoin`. `'join'` thì chạy `groupPhotoStep` và gọi `session.enterPhoto()` nếu chưa ở chế độ chụp. `'tooFar'`/`'busy'` thì đặt `notice` (UI hiện 4 giây) và **không** vào phiên.
  - `shoot`/`cancel` của phiên máy này đang ở trong thì chạy `groupPhotoStep` luôn, không xét lại khoảng cách.
- Người chơi tự thoát chế độ chụp (`P`/`Esc`) khi đang `posing` thì rời phiên: `ready = false`, gửi dáng `null`, không tự vào lại cho tới phiên sau. Thoát khi đang `countdown` thì giữ hành vi cũ (huỷ yêu cầu chụp đang chờ).
- Chủ phòng đổi (`room.hostId` khác lúc mở phiên) hoặc rời phòng thì phiên về `idle`. Nếu tin huỷ bị rơi, phiên tự hết hạn sau `GROUP_PHOTO_POSING_TIMEOUT_MS`.
- UI đọc `countdownSeconds`. Khi về 0 thì chụp bằng `takePhoto` có sẵn (tải PNG và lưu album như chụp tay), rồi xoá countdown. Người chơi vẫn ở chế độ chụp để chụp thêm hoặc thoát bằng `P`/`Esc`.
- Dáng:
  - Khi đi nhóm và `session.photo` thay đổi (vào chụp, đổi dáng, thoát), gửi `{kind: 'pose', data: {userId, poseId | null}}`.
  - Khi đang ở chế độ chụp, nhắc lại mỗi `POSE_REPEAT_MS`.
  - Tin dáng mang thêm `readyFor` (xem §2.2). Nhắc lại và gửi lại khi lỗi áp dụng cho cả `readyFor`.
  - Nhận dáng hợp lệ của người trong `members` thì lưu `poses: Map<userId, poseId>` và `readyFor: Map<userId, sessionId>`. `null` hoặc người đã rời thì xoá; dáng hết hạn thì xoá cả `readyFor`.
  - `RemoteRiders` đọc map này và gọi `RiderModel.setPose(poseId, stance)` (stance lấy từ `photoOptions`).
  - Dáng không được làm mới trong `POSE_STALE_MS = 9000` (3 lần nhắc) thì coi như đã thoát, vì Broadcast có thể rơi gói `null`.
  - Gửi dáng thất bại (`false` hoặc reject) thì gửi lại dáng hiện tại (kể cả `null`), tối đa 1 lần mỗi `POSE_RETRY_MS = 1000`. Dáng đã đổi thì không gửi lại dáng cũ.
- Yêu cầu chụp nhóm (`requestGroupCapture`) được giữ ở trạng thái chờ (`groupCapturePending`) tới khi máy rảnh (không đang chụp tay) thì chụp đúng một lần. Thoát chế độ chụp thì huỷ yêu cầu chờ.
- Không chống giả danh: người gửi tự khai `userId`, chỉ kiểm tra có trong `members`. Chấp nhận vì chỉ chơi với nhóm bạn và không có server riêng (CLAUDE.md).

### 3.4 Giao diện

- **Khung chat** góc dưới trái, phía trên đồng hồ tốc độ, mặc định thu gọn thành nút "💬" có badge số tin chưa đọc.
  - Mở ra thì thấy danh sách tin (nickname đậm, tin của mình căn phải), hàng emoji nhanh và ô nhập.
  - `Enter` gửi, `Esc` đóng.
  - Khi đóng, tin mới hiện toast 4 giây.
  - Dùng được ở phòng chờ (gắn trong `GroupLobby`) và khi đang đi (HUD).
- **Phím tắt:** `Enter` khi đang lái (không focus ô nhập nào) thì mở chat và focus ô nhập. Khi đang gõ trong ô nhập, mọi phím lái và phím tắt (`W/A/S/D`, mũi tên, `P`, `E`, `Tab`, `M`, `C`, `Space`) **không** được tác động vào game.
- **Nút "📸 Chụp chung"** chỉ chủ phòng thấy trên HUD khi đang đi nhóm. Bị vô hiệu khi đang cooldown.
  - `idle`: "📸 Chụp chung" gọi `open()`.
  - `posing`: nút chính thành "📸 Chụp (x/y sẵn sàng)" gọi `shoot()`, kèm nút "Huỷ" gọi `cancel()`.
  - `countdown`: nút bị vô hiệu.
- **Thành viên khi `posing`:** dòng "Tạo dáng rồi bấm Sẵn sàng" và nút "Sẵn sàng" / "Bỏ sẵn sàng" (gọi `setReady`). Khi `poseLocked()` thì các nút dáng trong panel bị vô hiệu kèm gợi ý "Bỏ sẵn sàng để đổi dáng". Khi `countdown` thì nút sẵn sàng bị vô hiệu.
  - Có đếm ngược: overlay số 3, 2, 1 to giữa màn hình kèm dòng "Tạo dáng nào!". Panel chụp ảnh vẫn mở để người chưa sẵn sàng đổi dáng.
  - `notice`: "Đoàn đang chụp chung ở km X, bạn ở xa quá" hoặc "Đoàn đang chụp chung, xong việc rồi chụp sau nhé".
- Nickname và text chat render như text React, không dùng `dangerouslySetInnerHTML`.
- Text giao diện đặt trong i18n vi/en.
- Telemetry e2e:
  - `data-chat-count` trên khung chat.
  - `data-photo-countdown` trên overlay.
  - `data-group-photo-phase` (`idle` | `posing` | `countdown`) và `data-group-photo-ready` (`true`/`false`) trên khối HUD chụp nhóm; `data-ready-count` (`x/y`) trên nút của chủ phòng.
  - `data-friend-poses` (`userId:poseId` cách nhau bằng dấu phẩy) trên `[data-world-ready]`.
