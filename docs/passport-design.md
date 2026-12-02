# Thiết kế hộ chiếu cột mốc và tài khoản (T19)

Phạm vi theo `SPEC.md`, mục 13:

- Đóng dấu khi tới điểm dừng, lưu dấu vào Supabase.
- Tạo tài khoản email + mật khẩu bằng cách nâng cấp tài khoản ẩn danh, **giữ nguyên user id**.
- Có màn đăng nhập để xem lại hộ chiếu trên máy khác.
- Người dùng tự tắt **Confirm email** trên Supabase Dashboard. Chưa có quên mật khẩu.

**Trạng thái: bản đề xuất để duyệt.** SQL dưới đây chỉ là thiết kế; chưa tạo migration, chưa chạy SQL, chưa thay đổi Dashboard hay code. Theo `CLAUDE.md` mục 6 và T19 trong `SPEC.md`, chỉ triển khai schema sau khi người dùng duyệt. Các quy tắc ngoài phần phạm vi bắt buộc được đề xuất bên dưới, chưa phải quyết định đã chốt.

Ngoài phạm vi: đồng bộ toàn bộ chuyến đi hoặc album ảnh, hộ chiếu công khai, bảng xếp hạng, OAuth, gộp hai tài khoản, đổi email/mật khẩu và xoá dấu qua giao diện. Không thêm dependency; tiếp tục dùng Supabase Free, Zustand, Zod và bộ test hiện có.

## 1. Cơ sở từ code hiện tại

### 1.1 Điểm dừng khác POI dịch vụ

- `packages/shared/src/route/schema.ts`: `RouteStop` có `id`, `name`, `kind`, toạ độ, `distM`, `offsetM`; không có `segmentId`. Id điểm dừng được kiểm tra không trùng **trong từng đoạn**.
- `packages/shared/src/poi/schema.ts`: POI là dịch vụ `fuel`, `food`, `lodging`, `repair`, có `osmId` và `segmentId` tuỳ chọn. `poiSegmentId` trong `poi/network.ts` dùng đoạn chính khi thiếu `segmentId`.
- `packages/shared/src/poi/logic.ts`: `stopAt(stops, distM)` lấy điểm dừng gần nhất trong bán kính dọc đường **200 m**, tính cả biên; `nearestPoi` mặc định 80 m. Client `SimSession` thực tế truyền **120 m** cho POI.
- `apps/web/src/ride/sim-session.ts`: `currentStops` lấy `stops` của segment đang chạy. `publish` xuất riêng `nearbyStop` và `nearbyPoi`. `openMenu` kiểm tra lại đúng mục tiêu, chỉ cho mở khi không tạm dừng và tốc độ < 15 km/h.
- `apps/web/src/hud/StopMenu.tsx`: phím E ưu tiên `nearbyPoi ?? nearbyStop`. Nếu gắn đóng dấu vào nút E thì một POI gần cột mốc có thể che mất thao tác đóng dấu.

Đề xuất chỉ đóng dấu **RouteStop**, không đóng dấu cho từng quán ăn, cây xăng hay tiệm sửa xe. Dùng điều kiện tới điểm dừng độc lập với menu dịch vụ.

### 1.2 Nguồn cột mốc và mạng đường

`packages/content/src/network.ts` parse `packages/content/networks/ha-giang.json`, xuất `haGiangNetwork` và `haGiangRoute`. `src/routes.ts` chỉ xuất lại tuyến chính; dùng riêng `haGiangRoute.stops` sẽ thiếu cột mốc nhánh và vòng.

Danh mục hộ chiếu lấy từ **tất cả `haGiangNetwork.segments[].stops`**, không nhập lại tên/km vào component:

| Segment | Id cột mốc hiện có |
| --- | --- |
| `ha-giang` | `tp-ha-giang`, `doc-bac-sum`, `cong-troi-quan-ba`, `yen-minh`, `doc-tham-ma`, `dinh-thu-ho-vuong`, `pho-co-dong-van`, `ma-pi-leng`, `meo-vac` |
| `lung-cu-cot-co` | `cot-co-lung-cu` |
| `vong-du-gia` | `du-gia` |
| `lung-cu-sa-phin`, `lung-cu-ma-le` | Chưa có điểm dừng |

Hiện có **11 cột mốc**. Khoá cột mốc là `(networkId, segmentId, stopId)`; không dùng tên, km, `dir`, seed, mã phòng hay `tripId` làm định danh. `networkId` lấy `haGiangNetwork.id` (hiện là `ha-giang`), khác với id ngẫu nhiên của một chuyến chơi.

`packages/content/src/trip.ts` và `packages/shared/src/trip/trip.ts` phân biệt lựa chọn về xe khách ở Mèo Vạc và về TP Hà Giang sau vòng Du Già. Dấu Mèo Vạc không phụ thuộc lựa chọn về xe khách; quay về TP Hà Giang không sinh dấu thứ hai cho cùng cột mốc.

### 1.3 Auth và save hiện có

- `apps/web/src/lib/supabase.ts` là cửa vào Supabase. Hiện có client tạo lười, interface cho phòng và `createSupabaseRoomTransport().signIn`: thử `getSession`, chỉ `signInAnonymously` khi chưa có session. Chơi solo hiện chưa có luồng auth riêng.
- Adapter hiện chỉ lộ auth cho phòng, RPC và channel; chưa có truy vấn bảng, `updateUser`, `signInWithPassword`, đăng xuất hay theo dõi đổi session. T19 cần mở rộng tại chính module này và dùng chung một SDK client, tránh tạo client Auth thứ hai.
- `apps/web/src/lib/save-storage.ts`: một slot solo `phuot-chibi:save:v1`; `group-save-storage.ts`: một slot nhóm `phuot-chibi:group-save:v1`. Đọc/ghi/xoá đều bọc try/catch.
- `packages/shared/src/save/schema.ts`: save phiên bản 1 lưu vị trí, mô phỏng, đồ đạc, sự kiện, thống kê; có trường mạng đường tuỳ chọn và `loopVisited`. Không có lịch sử ghé cột mốc, không có chủ sở hữu tài khoản.
- `SimSession.saveNow` chọn đúng slot solo/nhóm. Tự lưu mỗi 30 giây lái, khi đóng menu và các hành động quan trọng; lưu khi về đích. `resume`/`resumeGroup` phục hồi snapshot, không phục hồi một danh sách nơi đã ghé.
- URL dev được chặn lưu theo hai cờ `persistent`/`groupPersistent`. Cờ solo còn phụ thuộc không có nhóm nên không dùng nó một mình để cho phép hộ chiếu nhóm.

## 2. Schema Supabase đề xuất — cần duyệt trước

### 2.1 Quy tắc lưu dấu

Mỗi user có tối đa một dấu cho mỗi `(network_id, segment_id, stop_id)` trên toàn bộ các chuyến đi. Lần ghé sau, chạy ngược chiều, đổi độ khó, đi solo hay nhóm đều dùng chung dấu. Lưu lần tới đầu tiên mà máy chủ **nhận được**, không duy trì lịch sử nhiều chuyến.

Một bảng `public.passport_stamps` là đủ. Email và mật khẩu thuộc Supabase Auth; không tạo bảng tài khoản riêng, không sao chép mật khẩu hay token vào dấu. Không lưu mã phòng, ảnh, nickname hoặc trạng thái mô phỏng.

| Cột | Ý nghĩa |
| --- | --- |
| `user_id` | Chủ dấu, FK tới `auth.users.id`; mặc định lấy từ JWT |
| `network_id`, `segment_id`, `stop_id` | Khoá nội dung ổn định, slug tối đa 64 ký tự |
| `visited_at` | Thời gian thực UTC do client ghi khi tới nơi; giữ lại khi gửi bù offline |
| `created_at` | Thời gian máy chủ nhận dấu; client không được tự đặt |

### 2.2 SQL đầy đủ

Chỉ tạo migration chứa SQL tương ứng **sau khi bản thiết kế được duyệt**. Đoạn SQL này không sửa bảng phòng hay policy cũ.

```sql
begin;

create table public.passport_stamps (
  user_id uuid not null default auth.uid(),
  network_id text not null,
  segment_id text not null,
  stop_id text not null,
  visited_at timestamptz not null,
  created_at timestamptz not null default now(),

  constraint passport_stamps_pkey
    primary key (user_id, network_id, segment_id, stop_id),
  constraint passport_stamps_user_fkey
    foreign key (user_id) references auth.users (id) on delete cascade,
  constraint passport_stamps_network_slug check (
    char_length(network_id) between 1 and 64
    and network_id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
  ),
  constraint passport_stamps_segment_slug check (
    char_length(segment_id) between 1 and 64
    and segment_id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
  ),
  constraint passport_stamps_stop_slug check (
    char_length(stop_id) between 1 and 64
    and stop_id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
  ),
  constraint passport_stamps_visited_finite check (isfinite(visited_at)),
  constraint passport_stamps_created_finite check (isfinite(created_at))
);

-- PK đã tạo B-tree bắt đầu bằng user_id, network_id, đủ cho truy vấn
-- toàn bộ hộ chiếu của mình hoặc lọc theo mạng đường. Chưa cần index phụ.

alter table public.passport_stamps enable row level security;

revoke all privileges on table public.passport_stamps
  from public, anon, authenticated;
grant select on table public.passport_stamps to authenticated;
grant insert (user_id, network_id, segment_id, stop_id, visited_at)
  on table public.passport_stamps to authenticated;

create policy passport_stamps_select_own
  on public.passport_stamps
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy passport_stamps_insert_own
  on public.passport_stamps
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

commit;
```

- Quyền ứng dụng là **đọc và thêm dấu của mình**. Không cấp UPDATE/DELETE, không có policy cho hai thao tác này: dấu đã đồng bộ không bị ghi đè/xoá từ client, kể cả dấu của chính mình. Xoá Auth user sẽ xoá dấu qua FK.
- Tài khoản ẩn danh đã đăng nhập dùng role `authenticated`, cũng được đóng dấu; role `anon` chưa đăng nhập không có quyền bảng. Không chặn claim `is_anonymous`, vì phải lưu được trước khi nâng cấp tài khoản. Đây là phân biệt của [Supabase Anonymous Sign-Ins](https://supabase.com/docs/guides/auth/auth-anonymous).
- PK bảo đảm chống trùng cả khi hai tab/hai máy ghi cùng lúc; kiểm tra ở client chỉ để giảm request. Gửi bằng `upsert` với `onConflict: 'user_id,network_id,segment_id,stop_id'`, `ignoreDuplicates: true` (INSERT ON CONFLICT DO NOTHING), không dùng nhánh UPDATE. Đọc lại dấu chuẩn từ server sau khi gửi.
- Nếu chỉ dùng INSERT và nhận mã `23505`, chỉ coi là đã đồng bộ sau khi đọc được đúng khoá dưới session hiện tại. Các lỗi khác không được coi là thành công.
- Không đặt `visited_at <= created_at`: đồng hồ máy có thể lệch và dấu có thể được gửi bù. `visited_at` chỉ phục vụ hiển thị, không tính thưởng/thứ hạng. Hai máy ghi cùng dấu thì bản được nhận trước giữ nguyên, không bảo đảm là lần ghé sớm nhất tuyệt đối.
- Nội dung đang ở TS/JSON, không có bảng cột mốc để làm FK. Client validate khoá theo danh mục trước khi ghi. SQL chỉ kiểm tra định dạng, không chứng minh user thực sự tới nơi hoặc stop tồn tại; T19 không thêm chống gian lận. Hàng có khoá chưa biết vẫn giữ trong DB/cache nhưng UI không tính vào số dấu của danh mục hiện tại. Không tái sử dụng id cột mốc cũ cho địa danh khác.

## 3. Luồng đóng dấu và lưu offline

### 3.1 Khi nào tính là đã tới

Đề xuất **tự đóng dấu khi vị trí xe nằm trong vùng `stopAt` 200 m của điểm dừng trên segment hiện tại**, không yêu cầu bấm E hoặc mua dịch vụ. Điều kiện < 15 km/h hiện có chỉ dành cho mở menu; đề xuất không áp dụng điều kiện này cho hộ chiếu. Khoảng cách là dọc segment như logic đang dùng, không thêm kiểm tra GPS hay khoảng cách ngang mới.

Hàm thuần trong `packages/shared/src/passport/logic.ts` nhận danh mục, vị trí `(segmentId, distM, dir)` và tập khoá đã thấy; gọi lại `stopAt` với `stops` của đúng segment, trả dấu ứng viên mới. Không import React, Three, DOM hay Supabase. Giới hạn/slug của schema hộ chiếu được kiểm tra khi lập danh mục từ content; không sửa schema tuyến cũ chỉ để thêm giới hạn cho T19.

Các điểm tích hợp trong `SimSession`:

1. Sau khi bắt đầu chuyến thật hoặc phục hồi save, kiểm tra vị trí hiện tại. TP Hà Giang được dấu xuất phát ngay khi bắt đầu ở đó; chưa bấm bắt đầu ở màn chuẩn bị thì chưa đóng dấu.
2. Sau `commit` cập nhật vị trí xe, xét dấu **trước** nhánh trả sớm vì mở lựa chọn Mèo Vạc/về đích. Chạy hai chiều như nhau; ghé lại không sinh dấu mới.
3. Sau `fastTravel`, xét **vị trí `result.arrivedM` thực tế**, không tin vị trí đích yêu cầu. Nếu bị gián đoạn, chỉ đóng dấu khi vị trí thật vẫn nằm trong vùng 200 m; không tự đánh dấu các điểm đã bỏ qua.
4. Dấu không xuất phát từ `publish` (chạy nhiều lần và khi đổi UI), `saveNow`, ảnh chụp hay vị trí bạn bè. Các thao tác cứu hộ không được tự tạo dấu cho vị trí trung gian; việc kiểm tra vị trí tiếp tục qua luồng chơi bình thường.

Mỗi ứng viên được chuyển qua callback/sự kiện cục bộ tới bộ quản lý hộ chiếu ở client. Bộ quản lý ghi hàng đợi ngay; `SimSession` không chờ mạng, không gọi Auth/DB. Dedupe trong bộ nhớ và cache giúp không ghi localStorage mỗi khung hình. Nếu ghi hàng đợi thất bại, giữ ứng viên trong RAM và cho phép thử lưu lại.

Chơi nhóm: mỗi người chỉ kiểm tra và lưu vị trí của mình; không đóng dấu hộ cả đoàn và không broadcast dấu. Cột cờ Lũng Cú/ Du Già phải dùng segment tương ứng; cùng `distM` trên đoạn khác không được dấu.

URL dev: đề xuất chặn mọi ghi hộ chiếu thật khi có `net` hoặc một trong các tham số mô phỏng/preview hiện có (`km`, `fuel`, `difficulty`, `seed`, `fly`, `event`, `hour`, `weather`, `skipPrep`) và các tham số preview khác được code đọc như `segment`, `dir`, `cutscene`, `cliff`, `wall`, `tree`. Rà danh sách tham số thực tế khi triển khai, dùng chung một điều kiện ở luồng hộ chiếu; không sửa cơ chế save cũ trong T19. Test dùng storage/transport được tiêm, không mở đường ghi DB thật bằng URL test.

### 3.2 Cache và hàng đợi riêng

Khoá localStorage đề xuất:

- `phuot-chibi:passport:v1:<userId>`: `{ version: 1, userId, confirmed: [...], pending: [...] }`. Mỗi dấu mang khoá cột mốc và `visitedAt`; dấu xác nhận thêm `createdAt` từ server. Schema strict bằng Zod; dữ liệu đọc không hợp lệ thì báo cache lỗi, vẫn có thể tải lại phần đã lưu trên server.
- `phuot-chibi:passport-unbound:v1`: dấu tới nơi khi chưa tạo được session (mất mạng từ lần mở đầu), chỉ ở máy này. Chỉ gán cho **tài khoản ẩn danh đầu tiên do luồng chơi này tạo được**; ghi bền vào khoá user trước rồi mới xoá dấu tương ứng khỏi hàng đợi chưa gán. Dedupe làm việc chuyển dở dang có thể thử lại an toàn.

Không tự nhận dấu chưa gán khi đăng nhập một tài khoản email đã có. Giữ chúng riêng và báo chỉ lưu trên máy; gộp sang tài khoản khác nằm ngoài T19. Nếu session cũ đã biết user id nhưng hết hạn, tiếp tục xếp hàng dưới đúng id đó, không biến thành dấu chưa gán.

Mọi truy cập localStorage, kể cả getter, đều bọc try/catch như `save-storage.ts`. Lỗi/quota đầy không dừng game: giữ RAM, hiện rõ “Chưa lưu được dấu trên máy; có thể mất khi đóng trang”. Nếu DB vẫn ghi thành công thì tải lại được dấu đó trên máy khác.

### 3.3 Gửi lên Supabase

1. Khôi phục session hoặc tạo ẩn danh qua cửa vào dùng chung trong `lib/supabase.ts`, kể cả chơi solo. Chỉ tạo ẩn danh khi xác nhận chưa có session; lỗi refresh/mạng không được coi là không có session. Hợp nhất các yêu cầu tạo session đồng thời từ phòng và hộ chiếu để không tạo hai user.
2. Với user đã biết, đọc cache của đúng user, ghi `pending` trước request. UI phân biệt “Đang chờ đồng bộ”, “Đã lưu” và lỗi; không hiển thị dấu pending như đã lưu trên máy chủ.
3. Gửi các khoá chưa đồng bộ với thao tác bỏ qua trùng ở mục 2. Sau thành công, đọc lại dấu chuẩn, ghi `confirmed`, rồi bỏ đúng dấu đã xác nhận khỏi `pending`. Mất phản hồi sau khi server đã lưu thì gửi lại vẫn an toàn.
4. Mỗi user chỉ một lượt gửi đang chạy trong mỗi tab. Retry lỗi mạng/timeout/429/5xx có backoff (đề xuất 2, 5, 15, 30, tối đa 60 giây; tôn trọng Retry-After nếu có), dừng khi offline hoặc rời phiên. Thử lại khi có mạng, đăng nhập/refresh session thành công, mở hộ chiếu, hoặc bấm “Thử lại”. Không gửi mỗi frame và không cần Realtime cho bảng.
5. 401/hết phiên: chờ refresh hoặc đăng nhập lại, giữ pending. Lỗi quyền, schema hay dữ liệu: giữ dấu, hiện lỗi phù hợp, không lặp vô hạn và không báo đã lưu. Không có cấu hình Supabase thì vẫn chơi/lưu dấu cục bộ, báo chưa đồng bộ được.
6. `pagehide`/tab hidden chỉ cần cố lưu hàng đợi đồng bộ vào localStorage; không trông chờ request mạng hoàn thành lúc đóng tab. Tải lại trang thì gửi tiếp pending của đúng user.

Mỗi tác vụ mạng giữ user id và số hiệu phiên tại lúc bắt đầu. Khi đổi tài khoản, huỷ/tách tác vụ cũ, xoá phần hiển thị trong RAM trước khi nạp user mới; phản hồi trễ không được sửa cache/store của user mới. Pending A không bao giờ được sửa `user_id` thành B để gửi tiếp. Hai tab cập nhật cùng khoá phải đọc-hợp nhất lại cache và xử lý sự kiện `storage`; chỉ bỏ các mục đã được xác nhận, không ghi đè mất dấu chưa gửi của tab kia. PK ở DB vẫn là lớp chống trùng cuối cùng.

### 3.4 Quan hệ với save localStorage

- Hộ chiếu là tiến độ của tài khoản qua nhiều chuyến; save là snapshot chuyến gần nhất của trình duyệt. Giữ nguyên hai khoá save và `SAVE_VERSION = 1`; không thêm dấu vào `SaveGameSchema` hay `GroupSaveSchema`.
- “Đi chuyến mới”, “Bỏ chuyến nhóm”, kết thúc chuyến không xoá hộ chiếu/pending. Đăng nhập cũng không ghi đè vị trí, balo hoặc thống kê của save đang có trên máy.
- Save cũ không đủ dữ kiện suy ra lịch sử ghé: không quét mọi mốc có km nhỏ hơn vị trí save, không suy luận từ odometer/ảnh/`loopVisited`. Khi tiếp tục chỉ xét điểm đang đứng và các điểm tới sau đó.
- Không gán chủ sở hữu của save cũ cho một tài khoản một cách ngầm định. Đổi tài khoản thực hiện ở màn chuẩn bị, có thông tin rằng save chuyến đi vẫn thuộc trình duyệt này.
- Máy khác đăng nhập sẽ có hộ chiếu đã lên DB; **không tự tiếp tục chuyến đi cũ**, không có pending chưa gửi từ máy trước, không có album IndexedDB của máy trước.

## 4. Tài khoản và giao diện

### 4.1 Nâng cấp tài khoản ẩn danh

Màn “Lưu tài khoản” ở màn chuẩn bị nhận email, mật khẩu, nhập lại mật khẩu. Giữ session hiện tại, gọi `supabase.auth.updateUser` để liên kết email rồi đặt mật khẩu trên **cùng user**; không `signUp`, không đăng xuất trước. Theo [hướng dẫn nâng cấp tài khoản ẩn danh](https://supabase.com/docs/guides/auth/auth-anonymous), người dùng bật manual identity linking; người dùng cũng tự tắt **Confirm email** theo SPEC. Không thực hiện các thay đổi Dashboard trong task thiết kế này.

Đề xuất tách `updateUser({ email })` rồi `updateUser({ password })`, kiểm tra id không đổi sau mỗi bước. [API updateUser](https://supabase.com/docs/reference/javascript/auth-updateuser) cập nhật user đang đăng nhập. Khi triển khai phải kiểm chứng việc liên kết email với Confirm email tắt trên Supabase local/project thử; chỉ báo hoàn tất sau khi đặt mật khẩu thành công. Nếu bước sau lỗi, giữ session và trạng thái nâng cấp dở để thử tiếp, không tạo user thay thế.

Email đã thuộc tài khoản khác thì báo lỗi và cho chuyển sang màn đăng nhập; không gộp dấu hai user. Chưa có session vì offline thì giữ dấu trên máy và cho thử lại khi có mạng. Đổi thông tin đăng nhập không đổi khoá cache hay chủ dấu đã có.

Validate email và mật khẩu theo cấu hình Auth (ít nhất mức tối thiểu đã cấu hình), so khớp nhập lại; trim email, không trim mật khẩu. Không lưu mật khẩu vào Zustand lâu dài/localStorage/log; xoá dữ liệu form khi đóng hoặc thành công. SDK quản lý session; không tự sao chép access/refresh token sang cache hộ chiếu.

### 4.2 Đăng nhập trên máy khác và đổi tài khoản

- Có nút “Đăng nhập” ở màn chuẩn bị, gọi `signInWithPassword({ email, password })` qua adapter Supabase. Sai thông tin, mất mạng và bị giới hạn request có thông báo; lỗi không xoá pending cũ.
- Khi thành công, xoá trạng thái hộ chiếu đang hiển thị của user trước, tải tất cả dấu của user mới qua SELECT có RLS, hợp với pending/cache **cùng user id**, rồi gửi tiếp pending. Với danh mục hiện có chỉ 11 mốc, không cần phân trang hoặc subscription Realtime.
- Mỗi lần mở hộ chiếu hoặc tab trở lại foreground thì tải lại khi online; có nút “Thử lại”. Hai máy đang mở không cần cập nhật tức thì; mở lại hộ chiếu sẽ thấy dấu mới.
- Đăng nhập tài khoản khác không nhận dấu của khách cũ. Trước khi rời tài khoản ẩn danh, giải thích dấu của khách không được chuyển sang tài khoản đăng nhập và có thể không truy cập lại được sau khi mất session.
- Đăng xuất đề xuất dùng phạm vi local để máy khác vẫn đăng nhập. Nếu có pending, thông báo chưa lên máy chủ; giữ hàng đợi gắn id cũ. Chỉ đổi tài khoản/đăng xuất khi ở màn chuẩn bị và không còn phòng đang hoạt động; tránh làm sai `room-store.userId`, Presence hoặc quyền chủ phòng. Người chơi về màn chuẩn bị/rời phòng trước khi đổi tài khoản.
- Không có liên kết “Quên mật khẩu” hay luồng reset. Nếu Confirm email còn bật, báo chưa đáp ứng cấu hình T19; không thêm OTP/xác nhận email vào phạm vi này.

### 4.3 Màn hộ chiếu

Đề xuất đặt “Hộ chiếu và tài khoản” ở màn chuẩn bị, xem được cả trước và sau chuyến đi; các dấu vẫn được thu thập trong lúc lái mà không cần mở màn này. Danh sách theo thứ tự segment/content, hiện tên cột mốc, trạng thái chưa tới/chờ đồng bộ/đã lưu và ngày ghé. Có tổng số `đã lưu / 11`, số đang chờ tách riêng; mẫu số lấy từ danh mục, không viết cứng 11 trong JSX.

Hiện trạng thái khách hoặc email đã đăng nhập và các thao tác phù hợp. Không cần thêm phím tắt/modal trong khi lái ở T19, để không ảnh hưởng pause, hoạt cảnh và input hiện có. Mọi nhãn/lỗi qua `apps/web/src/i18n/vi.ts` và `en.ts`, theo phong cách HUD/màn chuẩn bị hiện tại; không render thẳng lỗi SDK ra giao diện.

## 5. Chia task sau khi duyệt

Mỗi dòng là một task riêng, tối đa 5 file (kể cả file test/export). Tên file mới dưới đây là đề xuất, **chưa được tạo trong lượt thiết kế**. A là viết test chấp nhận trước; B chỉ viết code để test A pass, không sửa test A hoặc test cũ. Không cần dependency hay thay đổi config kiểm tra.

| Task | File liên quan (sửa/tạo) | Test-first và tiêu chí xong |
| --- | --- | --- |
| P0 — Duyệt thiết kế | `docs/passport-design.md` (1) | Chốt mục 6 và SQL trước khi bắt đầu P1. Không chạy SQL khi chưa duyệt. |
| P1A — Test DB | `supabase/tests/database/passport.test.sql` (1 mới) | **Test-first.** pgTAP: đúng cột/PK/FK/index/RLS/ACL; role anon bị chặn; A/B chỉ thấy dấu mình; giả user id bị từ chối; authenticated thiếu sub bị chặn; INSERT thường trùng thất bại, DO NOTHING trùng vẫn chỉ một hàng; không UPDATE/DELETE, không tự đặt created_at; slug/timestamp sai bị chặn; xoá Auth user cascade. Test đỏ trước migration. |
| P1B — Schema | `supabase/migrations/<timestamp>_passport_stamps.sql` (1 mới) | Sau duyệt; đúng SQL mục 2, P1A pass bằng DB thật. Không sửa migration phòng. |
| P2A — Test quy tắc hộ chiếu | `packages/shared/src/passport/schema.test.ts`, `packages/shared/src/passport/logic.test.ts` (2 mới) | **Test-first bắt buộc cho shared.** Biên 200 m/ngoài biên, hai chiều, sai segment, danh mục đủ nhánh/vòng, dedupe, giữ đầu vào, parse cache sai, slug/timestamp sai, hợp pending/confirmed cùng user. |
| P2B — Logic thuần | `packages/shared/src/passport/schema.ts`, `packages/shared/src/passport/logic.ts` (2 mới), `packages/shared/src/index.ts` (1) | P2A pass; không DOM/SDK; danh mục nhận từ network, không sao chép nội dung vào shared. |
| P3A — Test cache | `apps/web/src/lib/passport-storage.test.ts` (1 mới) | **Test-first.** Lỗi getter/quota/JSON/version, tách A/B, unbound chuyển dở có thể thử lại, hợp cache giữa tab không mất pending, không đụng hai slot save. |
| P3B — Cache | `apps/web/src/lib/passport-storage.ts` (1 mới) | P3A pass; đọc/ghi có kết quả lỗi rõ, không ném ra vòng lặp game. |
| P4A — Test adapter Auth/DB | `apps/web/src/lib/passport-transport.test.ts`, `apps/web/src/lib/account-transport.test.ts` (2 mới) | **Test-first.** Dùng chung session, hai yêu cầu anonymous đồng thời chỉ tạo một user, lỗi refresh không tạo khách mới, nâng cấp giữ id, thất bại bước mật khẩu thử lại được, login lỗi giữ session, conflict-ignore và đọc lại đúng hàng, mapping lỗi. |
| P4B — Adapter Supabase | `apps/web/src/lib/supabase.ts` (1), `apps/web/src/lib/passport-transport.ts`, `apps/web/src/lib/account-transport.ts` (2 mới) | P4A và test transport phòng cũ pass; SDK calls chỉ trong `supabase.ts`; hai module còn lại chứa contract/type, không tự tạo SDK client. Room transport dùng chung cơ chế lấy/tạo session. |
| P5A — Test đồng bộ | `apps/web/src/passport/passport-store.test.ts`, `apps/web/src/passport/account-store.test.ts` (2 mới) | **Test-first.** Offline/reload, server lưu nhưng mất phản hồi, retry/backoff, lỗi RLS không coi thành công, signout/đổi user có phản hồi trễ, pending A không gửi sang B, unbound không tự gộp vào tài khoản có sẵn, đăng nhập rồi tải dấu máy khác. |
| P5B — Bộ quản lý | `apps/web/src/passport/passport-store.ts`, `apps/web/src/passport/account-store.ts` (2 mới) | P5A pass; tiêm transport/storage/clock, không retry vô hạn lỗi dữ liệu, quản lý listener/timeout và dispose. |
| P6A — Test gắn vào phiên | `apps/web/src/ride/sim-session.passport.test.ts` (1 mới) | **Test-first.** Bắt đầu/resume tại điểm dừng, commit trước nhánh finish/busChoice, Lũng Cú/Du Già, menu POI không che dấu, fast travel tới thật/gián đoạn, không backfill save cũ, nhóm chỉ đóng cho mình, URL dev không ghi thật. |
| P6B — Gắn phiên chơi | `apps/web/src/ride/sim-session.ts`, `apps/web/src/world/World.tsx` (2) | P6A pass; tiêm callback thu dấu vào phiên; không gọi mạng trong commit, không đổi SaveGameSchema. Test save/POI/trip/nhóm hiện có tiếp tục pass. |
| P7 — Tạo màn hộ chiếu/tài khoản | `apps/web/src/passport/PassportScreen.tsx`, `apps/web/src/passport/AccountForm.tsx`, `apps/web/src/passport/passport.css` (3 mới), `apps/web/src/i18n/vi.ts`, `apps/web/src/i18n/en.ts` (2) | UI không bắt buộc test-first. Có pending/lỗi/thử lại, form nâng cấp/login, keyboard/focus, i18n; đọc store, chưa gắn vào màn chuẩn bị. |
| P8 — Gắn giao diện và vòng đời | `apps/web/src/prep/PrepScreen.tsx`, `apps/web/src/App.tsx` (2), `apps/web/src/passport/PassportProvider.tsx` (1 mới) | Khởi tạo store/cache và auth listener một lần, dispose đúng; nút mở từ chuẩn bị; chặn đổi tài khoản trong phòng/đang đi; tạo khách khi bắt đầu chơi hoặc cần nâng cấp, không tạo khách chỉ để hiện form đăng nhập. Không đọc SDK ngoài adapter. |
| P9 — Kiểm thử luồng hoàn chỉnh | `apps/web/e2e/passport.e2e.ts`, `apps/web/e2e/account.e2e.ts` (2 mới) | Hai browser context: khách có dấu → nâng cấp → đăng nhập máy khác thấy cùng dấu; thử offline/reload/retry, hai user tách biệt, chuyến mới không mất dấu, không có reset password. Dùng Supabase local và transport được tiêm cho lỗi xác định; không dựa riêng vào mock để kết luận Auth/RLS đúng. Chụp ảnh màn chuẩn bị/hộ chiếu/form để đối chiếu UI. |
| P10 — Hướng dẫn vận hành | `supabase/README.md` (1) | Ghi cách áp dụng migration đã duyệt, Anonymous sign-ins/manual linking/Confirm email, checklist chơi thử và giới hạn save cục bộ. Không đọc/sửa `.env` hay tự đổi Dashboard. |

Thứ tự: P0 → P1A/B, P2A/B → P3A/B → P4A/B → P5A/B → P6A/B → P7 → P8 → P9 → P10. Mỗi cặp A/B làm tuần tự. P1A/B phải xong trước kiểm thử tích hợp DB của P4/P9.

Kiểm chứng khi triển khai: chạy test đích của từng task, rồi lint/typecheck/test và kiểm tra integrity theo `CLAUDE.md`; DB theo quy trình `supabase/README.md`. Cuối T19 chạy build/e2e phù hợp và thử Auth thật với cấu hình Dashboard đã thống nhất. Không sửa test cũ/config hoặc hạ tiêu chí để pass. **Lượt này chỉ viết thiết kế, không chạy build/test và không tạo các file trong bảng task.**

Checklist chấp nhận cuối T19:

1. Bắt đầu chuyến thật, nhận dấu xuất phát; đi tới cột mốc nhận dấu một lần; quay lại không tăng số dấu.
2. Tới Cột cờ Lũng Cú và Du Già đúng segment; POI dịch vụ không tạo dấu riêng.
3. Mất mạng, tới điểm dừng, reload: dấu vẫn chờ; có mạng gửi lại, không trùng.
4. Nâng cấp khách có dấu, kiểm tra user id giữ nguyên; đăng nhập trên trình duyệt khác thấy dấu đã lên server.
5. Tài khoản B không đọc/ghi dấu A; phản hồi trễ của A không xuất hiện trong hộ chiếu B.
6. Chuyến mới không mất hộ chiếu; máy khác không tự nhận save/album; URL preview không làm bẩn hộ chiếu thật.

## 6. Câu hỏi cần người dùng quyết định

1. **Schema và vòng đời dấu:** duyệt một bảng/RLS ở mục 2, mỗi tài khoản một dấu cho mỗi cột mốc qua mọi chuyến, chỉ thêm/đọc, không sửa/xoá dấu từ client?
2. **Điều kiện tới nơi:** tự đóng dấu trong vùng 200 m trên đúng segment, bất kể tốc độ như đề xuất, hay phải giảm dưới 15 km/h/ghé menu? Có tính TP Hà Giang ngay khi xuất phát?
3. **Đi nhanh:** có tính dấu tại vị trí tới thực tế (kể cả chuyến bị gián đoạn nhưng đã trong vùng 200 m), và không tính điểm bỏ qua như đề xuất?
4. **Đăng nhập tài khoản đã có:** đồng ý giữ dấu của khách riêng, không tự gộp vào tài khoản email khác; dấu chưa có session chỉ gán cho khách đầu tiên của luồng chơi này?
5. **Vị trí giao diện:** đồng ý đặt hộ chiếu/tạo tài khoản/đăng nhập ở màn chuẩn bị, chỉ cho đổi tài khoản khi đã rời phòng, và máy khác chỉ đồng bộ dấu như đề xuất?
