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

GroupPhotoSchema (strict) = { id: z.uuid(), userId: z.uuid() }       // userId là người bấm
PoseSignalSchema (strict) = { userId: z.uuid(), poseId: slug | null } // null = đã thoát chế độ chụp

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

- `createGroupPhoto(roomStore, session-like, { now, randomUUID, syncFriends })` giữ state `{ countdown: { id; startedAtMs } | undefined; notice: 'tooFar' | 'busy' | undefined; cooldownUntilMs }`.
- Chủ phòng gọi `start()`. Không phải chủ phòng, đang trong cooldown hoặc đang đếm ngược thì trả `false`. Ngược lại gửi `{kind: 'photo', data: {id, userId}}`.
- `start()` gửi thất bại (`sendSignal` trả `false`) thì trả `false` và **không** đặt cooldown.
- API cho UI: `getState()`, `start()`, `tick(): 'capture' | undefined` (gọi mỗi frame; trả `'capture'` đúng một lần khi đếm về 0, đồng thời nhắc lại dáng), `poses()`, `dispose()`.
- Nhận `'photo'`:
  - Validate schema.
  - Đang có countdown thì bỏ qua.
  - Tin có `id` trùng với lần chụp gần nhất (echo đến muộn sau khi đã chụp) cũng bỏ qua.
  - Gọi `groupPhotoJoin`. Kết quả `'join'` thì bắt đầu countdown và gọi `session.enterPhoto()` nếu chưa ở chế độ chụp. `'tooFar'`/`'busy'` thì đặt `notice` (UI hiện 4 giây). `'notHost'` thì bỏ qua.
- UI đọc `countdownSeconds`. Khi về 0 thì chụp bằng `takePhoto` có sẵn (tải PNG và lưu album như chụp tay), rồi xoá countdown. Người chơi vẫn ở chế độ chụp để chụp thêm hoặc thoát bằng `P`/`Esc`.
- Dáng:
  - Khi đi nhóm và `session.photo` thay đổi (vào chụp, đổi dáng, thoát), gửi `{kind: 'pose', data: {userId, poseId | null}}`.
  - Khi đang ở chế độ chụp, nhắc lại mỗi `POSE_REPEAT_MS`.
  - Nhận dáng hợp lệ của người trong `members` thì lưu `poses: Map<userId, poseId>`. `null` hoặc người đã rời thì xoá.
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
  - Có đếm ngược: overlay số 3, 2, 1 to giữa màn hình kèm dòng "Tạo dáng nào!". Panel chụp ảnh vẫn mở để mọi người đổi dáng.
  - `notice`: "Đoàn đang chụp chung ở km X, bạn ở xa quá" hoặc "Đoàn đang chụp chung, xong việc rồi chụp sau nhé".
- Nickname và text chat render như text React, không dùng `dangerouslySetInnerHTML`.
- Text giao diện đặt trong i18n vi/en.
- Telemetry e2e:
  - `data-chat-count` trên khung chat.
  - `data-photo-countdown` trên overlay.
  - `data-friend-poses` (`userId:poseId` cách nhau bằng dấu phẩy) trên `[data-world-ready]`.
