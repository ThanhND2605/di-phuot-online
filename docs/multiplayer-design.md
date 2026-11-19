# Thiết kế chơi nhóm, phần phòng chờ (T14)

Phạm vi T14: đăng nhập ẩn danh, nickname, tạo/vào phòng bằng mã 6 ký tự, phòng chờ có danh sách người (Presence), chủ phòng bấm "Xuất phát" để cả đoàn sang màn chuẩn bị với cùng độ khó và seed. Đồng bộ vị trí là T15, chat và chụp chung là T16.

Luồng:
- Màn chuẩn bị (chơi một mình) giữ nguyên. Phần đầu màn có thêm nút "Đi nhóm". Không có Supabase (thiếu biến môi trường) và không dùng `?net=local` thì nút bị tắt kèm dòng giải thích.
- Đi nhóm: nhập nickname (nhớ trong `localStorage`, khoá `phuot-chibi:nickname`), rồi chọn:
  - **Tạo phòng**: chọn độ khó, nhận mã phòng.
  - **Vào phòng**: nhập mã.
- Phòng chờ: mã phòng (nút sao chép), danh sách người (chủ phòng đánh dấu), "Xuất phát" (chỉ chủ phòng), "Rời phòng".
- Xuất phát: cả đoàn quay lại màn chuẩn bị. Độ khó bị khoá theo phòng, seed lấy từ phòng, mỗi người tự chọn xe, bảo dưỡng và đồ. Phiên nhóm không đọc, không ghi, không xoá bản lưu.
- Chủ phòng rời phòng chờ: người còn lại thấy "Chủ phòng đã rời phòng" và chỉ có thể rời phòng. Không chuyển quyền chủ phòng.

## 1. Logic thuần (`packages/shared/src/room/`)

Không import React, Three, DOM hay `@supabase/*`.

```ts
ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'  // 32 ký tự, bỏ I, O, 0, 1
ROOM_CODE_LENGTH = 6
ROOM_MAX_MEMBERS = 10
NICKNAME_MAX_LENGTH = 16
ROOM_SEED_MAX = 2147483647

RoomCodeSchema = z.string() khớp /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/
RoomSchema (strict) = {
  code: RoomCodeSchema,
  hostId: z.uuid(),
  difficultyId: 'relaxed' | 'phuot' | 'real',
  seed: số nguyên 0..ROOM_SEED_MAX,
  status: 'lobby' | 'riding',
}
PresenceMemberSchema (bỏ qua trường thừa, ví dụ presence_ref của Supabase) = {
  userId: z.uuid(),
  nickname: chuỗi mà normalizeNickname giữ nguyên (đã chuẩn hoá),
  joinedAt: số nguyên ≥ 0 (epoch ms),
}
type Room, PresenceMember
interface LobbyMember extends PresenceMember { isHost: boolean }
type JoinCheck = 'ok' | 'notFound' | 'started' | 'full'

normalizeRoomCode(input: string): string | null
generateRoomCode(bytes: ArrayLike<number>): string
normalizeNickname(input: string): string | null
lobbyMembers(presence: Record<string, readonly unknown[]>, hostId: string): LobbyMember[]
checkJoin(input: { room: Room | null; members: readonly LobbyMember[]; userId: string }): JoinCheck
```

- `normalizeRoomCode`: bỏ mọi khoảng trắng và dấu `-`, đổi sang chữ hoa. Kết quả khớp `RoomCodeSchema` thì trả về, không thì `null`. Không tự đổi `O` thành `0` hay ngược lại.
- `generateRoomCode`: cần ít nhất 6 phần tử, mỗi phần tử là số nguyên 0..255, sai thì `RangeError`. Ký tự thứ i = `ROOM_CODE_ALPHABET[bytes[i] % 32]` (256 chia hết cho 32 nên không lệch). Chỉ dùng 6 phần tử đầu.
- `normalizeNickname`: chuẩn hoá Unicode NFC, bỏ khoảng trắng hai đầu, gộp chuỗi khoảng trắng bên trong thành một dấu cách. Trả `null` khi rỗng, dài hơn 16 **code point** (`Array.from`), hoặc chứa ký tự thuộc `\p{C}` (ký tự điều khiển, ký tự định dạng như U+200D, ký tự riêng). Tiếng Việt có dấu hợp lệ. Chuỗi đã chuẩn hoá đưa vào lại cho cùng kết quả.
- `lobbyMembers`: `presence` có dạng của `channel.presenceState()` (khoá → mảng meta). Mỗi meta qua `PresenceMemberSchema`, meta không hợp lệ bị bỏ. Cùng `userId` (nhiều tab, nhiều khoá) chỉ giữ một, lấy meta có `joinedAt` nhỏ nhất. Sắp xếp: chủ phòng (`userId === hostId`) trước, rồi `joinedAt` tăng dần, rồi `userId` tăng dần. Không cắt bớt. Không sửa đầu vào.
- `checkJoin`, xét theo thứ tự: `room` null → `'notFound'`; `status === 'riding'` → `'started'`; `userId` đã có trong `members` → `'ok'`; `members.length ≥ 10` → `'full'`; còn lại `'ok'`.

## 2. Cơ sở dữ liệu (`supabase/`)

Bảng `public.rooms`:

| Cột | Kiểu | Ràng buộc |
|---|---|---|
| `code` | text, khoá chính | khớp regex mã phòng |
| `host_id` | uuid | not null, tham chiếu `auth.users(id)` on delete cascade |
| `difficulty_id` | text | not null, thuộc `relaxed`, `phuot`, `real` |
| `seed` | integer | not null, 0..2147483647 |
| `status` | text | not null, mặc định `lobby`, thuộc `lobby`, `riding` |
| `created_at` | timestamptz | not null, mặc định `now()` |
| `started_at` | timestamptz | null |

- Bật RLS, **không có policy nào**, thu hồi mọi quyền trên bảng từ `anon` và `authenticated`. Client chỉ đi qua 3 hàm RPC dưới đây, nên không ai liệt kê được danh sách phòng.
- Các hàm là `security definer`, `set search_path = ''`, chỉ `authenticated` được `execute` (người đăng nhập ẩn danh cũng là `authenticated`). Thu hồi `execute` từ `public` và `anon`.
- Phòng **hết hạn** khi `created_at < now() - interval '24 hours'`. Phòng hết hạn coi như không tồn tại.
- Lỗi ném bằng `raise exception '<mã>'`, client nhận diện bằng mã:
  - `not_authenticated`: `auth.uid()` null.
  - `invalid_difficulty`, `invalid_code`: tham số sai.
  - `rate_limited`: đã tạo 5 phòng trong 1 giờ qua.
  - `room_not_found`: không có phòng, hoặc đã hết hạn.
  - `not_host`: người gọi không phải chủ phòng.

Hàm:
- `create_room(p_difficulty text) returns public.rooms`: kiểm tra đăng nhập, độ khó, giới hạn 5 phòng/giờ/người. Xoá các phòng hết hạn (dọn rác, không cần cron). Sinh mã ngẫu nhiên bằng `extensions.gen_random_bytes` theo đúng cách của `generateRoomCode`, chèn với `on conflict do nothing`, thử lại tối đa 10 lần. `seed` ngẫu nhiên trong 0..2147483647.
- `get_room(p_code text) returns public.rooms`: kiểm tra đăng nhập. `p_code` sai định dạng thì `invalid_code`. Trả phòng chưa hết hạn, hoặc `null` khi không có.
- `start_room(p_code text) returns public.rooms`: kiểm tra đăng nhập, định dạng mã. Phòng không có hoặc hết hạn → `room_not_found`. Người gọi không phải chủ → `not_host`. `lobby` → đổi sang `riding`, đặt `started_at = now()`. Đã `riding` thì trả nguyên phòng (gọi lại không lỗi).

Test DB viết bằng pgTAP trong `supabase/tests/`, chạy bằng `npx supabase test db` trên Supabase local (Docker). CI chưa chạy test này.

## 3. Client (`apps/web`)

### 3.1 Transport (`apps/web/src/net/room-transport.ts`)

```ts
type RoomError =
  | 'unconfigured' | 'auth' | 'network' | 'invalidCode' | 'notFound'
  | 'started' | 'notStarted' | 'full' | 'rateLimited' | 'notHost'

interface RoomChannel {
  leave(): Promise<void>;
  sendStart(): Promise<void>;
  sendRide(snapshot: RideSnapshot): Promise<void>;
}
interface RoomHandlers {
  onMembers(members: LobbyMember[]): void;
  onStart(): void;
  onRide(payload: unknown): void;
}
interface RoomTransport {
  signIn(): Promise<string>;                 // trả userId
  createRoom(difficultyId: DifficultyId): Promise<Room>;
  getRoom(code: string): Promise<Room | null>;
  startRoom(code: string): Promise<Room>;
  joinChannel(
    code: string,
    me: PresenceMember,
    handlers: RoomHandlers,
    hostId: string,
    options?: { rejoin?: boolean },
  ): Promise<RoomChannel>;
}
class RoomTransportError extends Error { readonly code: RoomError }
```

- Mọi phương thức lỗi thì ném `RoomTransportError`. Mỗi lời gọi mạng có hạn 10 giây, quá hạn là `'network'`.
- `joinChannel`: vào kênh, đợi lần đồng bộ Presence đầu tiên, gọi `checkJoin` với danh sách hiện có. Khác `'ok'` thì rời kênh và ném lỗi tương ứng. `'ok'` thì mới `track(me)`. Sau đó mỗi lần Presence đổi gọi `onMembers(lobbyMembers(...))`. Nhận sự kiện `start` thì gọi `onStart()`.
- `sendStart`: phát sự kiện broadcast `start` (payload rỗng `{}`).
- `options.rejoin` truyền vào `checkJoin`: cho phép phòng `riding`, phòng `lobby` trả `notStarted`; vẫn kiểm tra sức chứa.
- `sendRide`: Supabase gửi `{ type: 'broadcast', event: 'ride', payload: snapshot }`, kết quả khác `ok` → `network`. Nhận `ride` chuyển nguyên `message.payload` tới `onRide`, kể cả dữ liệu sai; bên đồng bộ chịu trách nhiệm validate. Giữ `broadcast.self: true`.
- Cục bộ dùng envelope `{ type: 'ride', payload: snapshot }`, lọc bằng `RideSnapshotSchema` trước khi nhận; `sendRide` gửi tab khác và tự gọi `onRide(snapshot)` đồng bộ để khớp `self: true`.

Hai bản cài đặt:
- **Supabase** (`apps/web/src/lib/supabase.ts`, nơi duy nhất import `@supabase/supabase-js`). Đọc `import.meta.env.VITE_SUPABASE_URL` và `VITE_SUPABASE_ANON_KEY`. Thiếu một trong hai thì `isSupabaseConfigured()` trả `false` và không tạo client.
  - `signIn`: dùng phiên sẵn có, không có thì `signInAnonymously()`.
  - RPC trả `snake_case`, đổi sang `Room` rồi validate bằng `RoomSchema`. Sai schema → `'network'`.
  - Kênh: tên `room:<CODE>`, `presence.key = userId`, sự kiện broadcast `start`. Sau khi vào phòng, mỗi lần `SUBSCRIBED` lại sẽ `track(me)` (lỗi được bỏ qua), rồi gọi `onStart` để đối soát RPC; gọi thừa an toàn vì store luôn xác minh server.
  - Mã lỗi server đổi thành `RoomError`: `rate_limited` → `rateLimited`, `room_not_found` → `notFound`, `not_host` → `notHost`, `invalid_code` → `invalidCode`, `not_authenticated` → `auth`, còn lại → `network`.
- **Cục bộ** (`?net=local`): chơi thử hai tab trên cùng máy, không cần mạng. Phòng lưu trong `localStorage` (khoá `phuot-chibi:local-rooms`), Presence và `start` đi qua `BroadcastChannel('phuot-chibi:room:<CODE>')`. Mỗi tab có `userId` riêng (uuid trong `sessionStorage`). Thành viên phát nhịp mỗi 1 giây, quá 4 giây không thấy nhịp thì coi như đã rời. Áp dụng cùng luật hết hạn và `not_host`. Đây là chế độ dev như `?km=`: phiên mở bằng `?net=local` không dùng bản lưu.

### 3.2 Trạng thái phòng (`apps/web/src/net/room-store.ts`)

Store Zustand (vanilla, `zustand/vanilla`) tạo bằng `createRoomStore(transport, now = Date.now, timers?)` (tiêm `setTimeout`/`clearTimeout`/`setInterval`/`clearInterval`; mặc định bọc arrow function) để test truyền transport giả.

```ts
status: 'idle' | 'busy' | 'lobby' | 'started'
userId?: string; room?: Room; members: LobbyMember[]; hostLeft: boolean
error?: RoomError | 'invalidNickname'
create(nickname: string, difficultyId: DifficultyId): Promise<void>
join(nickname: string, codeInput: string): Promise<void>
rejoin(nickname: string, codeInput: string): Promise<void>
sendRide(snapshot: RideSnapshot): Promise<boolean>
onRide(listener: (payload: unknown) => void): () => void
start(): Promise<void>      // chỉ chủ phòng
leave(): Promise<void>
```

- Đang `busy` thì mọi hành động khác bị bỏ qua. Hành động mới xoá `error` cũ.
- `create`/`join`: nickname qua `normalizeNickname` (sai → `invalidNickname`, không gọi mạng). `me = { userId, nickname đã chuẩn hoá, joinedAt: now() }`.
- `start` khi không phải chủ phòng → `notHost`, không gọi mạng. `startRoom` hoặc `sendStart` lỗi → giữ `lobby`, đặt `error` (bấm lại được vì `start_room` gọi lại không lỗi).
- Sau `leave`, callback cũ của kênh (`onMembers`, `onStart`) bị bỏ qua. `join` chuẩn hoá mã bằng `normalizeRoomCode`, sai → `invalidCode`. Gọi `signIn`, rồi `createRoom` hoặc `getRoom` (null → `notFound`, `riding` → `started`), rồi `joinChannel`. Thành công → `lobby`. Lỗi → về `idle` kèm `error`, không để kênh treo.
- `rejoin`: chuẩn hoá giống `join`, `getRoom` phải trả `riding` (`lobby` → `notStarted`, null → `notFound`), rồi `joinChannel(..., { rejoin: true })`. Thành công vào thẳng `started`, không qua `lobby`, không bật poll lobby.
- `sendRide` chỉ gửi khi `started`; lỗi hoặc chưa bắt đầu trả `false`, không đặt `error`. `onRide` đăng ký listener và trả hàm huỷ; chuyển payload trực tiếp ngoài state Zustand để tránh render theo nhịp vị trí. Generation chặn callback kênh cũ sau leave hoặc lần vào phòng thất bại.
- `start`: `startRoom`, rồi `sendStart`, rồi chuyển `started`.
- `onStart` trong lúc `enter` chưa xong chỉ ghi nhận cần xác minh; sau khi `joinChannel` thành công và store đã ở `lobby` mới gọi `getRoom`. Không chuyển `started` ngược về `lobby`.
- Khi nhận `onStart` (kể cả khi nối lại): gọi lại `getRoom`. Chỉ chuyển `started` khi phòng trả về có `status === 'riding'`, để một tin `start` giả không đẩy cả đoàn đi.
- Xác minh lỗi `network` thử lại tối đa 3 lần sau 2 s, 5 s, 10 s; trả `lobby` hoặc lỗi khác thì không thử lại. Trong `lobby`, đối soát thêm mỗi 20 s (3 RPC/phút/người khi ổn định); gộp các yêu cầu đang xác minh/chờ retry. Huỷ timer khi rời phòng hoặc `started`, bỏ kết quả cũ khi token đổi.
- Khi `started`, kênh vẫn mở (T15 dùng). `leave` rời kênh và về `idle`.
- Chủ phòng không còn trong `members` → cờ `hostLeft`.

### 3.3 Phiên chơi nhóm

`SimSession` thêm:
- `group: { code: string; difficultyId: DifficultyId; seed: number } | undefined`.
- `enterGroup(room: Room): boolean`. Chỉ chạy khi đang ở màn chuẩn bị và chưa bắt đầu chuyến. Đặt seed chuyến = `room.seed`, độ khó = `room.difficultyId`, tạo lại trạng thái ban đầu và trạng thái sự kiện theo seed mới giống như constructor làm.
- `persistent` thành getter: đúng khi URL không có tham số dev **và** không có `group`. Nhờ vậy mọi chỗ đang chặn đọc/ghi/xoá bản lưu tự áp dụng cho phiên nhóm.

Màn chuẩn bị ở chế độ nhóm: ẩn thẻ "Tiếp tục", khoá bước độ khó theo phòng, hiện dòng "Phòng ABC123 · N người".

### 3.4 Bảo mật

- Nickname và mã phòng chỉ hiển thị qua React text, không dùng `innerHTML`.
- Anon key là khoá công khai. Quyền thật nằm ở RLS và các hàm RPC.
- Ai biết mã phòng thì nghe được kênh Realtime của phòng đó. Chấp nhận được vì chỉ chơi với nhóm bạn.
