# SPEC: Phượt Chibi (tạm)

> Tài liệu thiết kế game và kế hoạch MVP. Claude đọc file này để lập kế hoạch và giao task cho Codex.
> Trạng thái task: `[ ]` chưa làm · `[~]` đang làm · `[x]` xong. Claude cập nhật trạng thái sau mỗi task.

## 1. Tầm nhìn

Game giải trí trên trình duyệt: đi phượt các cung đường thật ở Việt Nam với nhân vật 3D chibi. Đường đi bám theo hình dạng và độ cao thật, nên người từng đi Hà Giang sẽ nhận ra các khúc cua của Mã Pí Lèng. Cảnh vật được cách điệu kiểu chibi, ấm áp, dễ thương. Có thể đi một mình hoặc rủ tối đa 10 người bạn.

**Cảm xúc muốn tạo ra:** "chuyến đi thật nhưng dễ thương". Có lo xăng, có mỏi, có mưa, nhưng cuối cùng được một album ảnh đẹp với bạn bè.

**Ngoài phạm vi MVP:** ô tô, máy bay, xe khách, cung đường khác, voice chat, kiếm tiền, app điện thoại, tiếng Anh.

## 2. Vòng lặp chơi chính

```
Chuẩn bị (chọn độ khó, xếp balo, kiểm tra xe)
   → Lái xe trên đường (quản lý xăng / thể lực / thời tiết)
   → Dừng ở điểm (ngắm cảnh, chụp ảnh, ăn, đổ xăng, nghỉ homestay)
   → Sự kiện ngẫu nhiên (thủng săm, mưa, sương mù, gặp người địa phương)
   → Về đích: nhật ký hành trình và album ảnh
```

## 3. Cung đường MVP: Hà Giang → Mèo Vạc (QL4C, một chiều)

| # | Điểm dừng | Loại | Ghi chú gameplay |
|---|---|---|---|
| 1 | TP Hà Giang | Xuất phát | Cửa hàng đồ, thuê/kiểm tra xe, cây xăng |
| 2 | Dốc Bắc Sum | Cảnh quan | Dốc dài, tốn xăng và thể lực |
| 3 | Cổng trời Quản Bạ, Núi đôi Cô Tiên | Check-in | Điểm chụp ảnh đầu tiên |
| 4 | Yên Minh (rừng thông) | Nghỉ | Ăn trưa, cây xăng |
| 5 | Dốc Thẩm Mã | Cảnh quan | Khúc cua đẹp, điểm chụp ảnh |
| 6 | Dinh thự họ Vương (Sà Phìn) | Check-in | Tuỳ chọn ghé |
| 7 | Phố cổ Đồng Văn | Nghỉ đêm | Homestay, chợ phiên (chủ nhật trong game) |
| 8 | Đèo Mã Pí Lèng, view sông Nho Quế | Cao trào | Đoạn đẹp nhất, sương mù, chụp ảnh nhóm |
| 9 | Mèo Vạc | Đích | Tổng kết hành trình |

- Dữ liệu tọa độ và hình dạng đường: lấy từ OSM bằng script, không nhập tay.
- **Nén thời gian và khoảng cách:** hình học đường và độ cao giữ tỷ lệ thật 1:1 (để nhận ra các khúc cua tay áo). Nén bằng `SPEED_SCALE` (mặc định ×3: đồng hồ hiện tốc độ thật, xe di chuyển nhanh hơn) và `TIME_SCALE`, để cả cung đường mất khoảng 60–90 phút chơi. Có "đi nhanh" giữa hai điểm dừng đã mở khóa.

## 4. Hệ thống mô phỏng (logic thuần trong `packages/shared`)

| Hệ thống | Quy tắc chính |
|---|---|
| Xăng | Tiêu hao theo tốc độ, độ dốc và tải trọng balo. Bình khoảng 4 lít ≈ 150 km (theo tỷ lệ). Hết xăng thì phải dắt xe (rất chậm) hoặc gọi người giúp (mất tiền) |
| Thể lực | Giảm theo thời gian lái, đường xấu, mưa, đói. Thấp thì tay lái rung, tầm nhìn mờ. Hồi khi nghỉ, ăn, ngủ |
| Đói / khát | Giảm theo thời gian. Ăn đặc sản địa phương hồi nhiều hơn |
| Tình trạng xe | Lốp, phanh, xích, nhớt. Hỏng ngẫu nhiên theo xác suất, tăng khi xe đã xuống cấp hoặc đổ đèo phanh gấp. Sửa bằng đồ mang theo hoặc tiệm sửa xe |
| Thời tiết | Lấy thời tiết thật từ Open-Meteo (tuỳ chọn) hoặc kịch bản ngẫu nhiên. Mưa làm đường trơn; thiếu áo mưa thì ướt và mất thể lực |
| Thời gian | Ngày/đêm. Lái đêm tầm nhìn kém, tăng rủi ro |
| Tiền | Ngân sách ban đầu. Chi cho xăng, ăn, homestay, sửa xe |
| Balo | Giới hạn thể tích và cân nặng. Đồ mang theo quyết định cách xử lý sự kiện |

**Độ khó** (chọn lúc bắt đầu, đổi được khi đang chơi):
- **Thư giãn:** không hết xăng, không hỏng xe, thể lực giảm chậm.
- **Phượt thủ:** mặc định, mọi hệ thống bật ở mức vừa.
- **Thật:** tiêu hao và xác suất hỏng cao, không có "đi nhanh".

Các hệ số đặt trong `packages/content/difficulty.ts`, không viết cứng trong code.

## 5. Lái xe và camera

- Xe bám theo spline đường thật. Người chơi điều khiển: ga, phanh, lệch trái/phải trong lòng đường (không lao ra vực).
- Phím: `W/S` hoặc `↑/↓` để ga/phanh, `A/D` để lệch làn, `Space` phanh gấp, `C` đổi camera, `P` chế độ chụp ảnh, `M` bản đồ, `Tab` balo.
- Xe nghiêng theo cua, tốc độ tối đa giảm khi lên dốc, có hiệu ứng đổ đèo.
- Camera: sau lưng (mặc định), góc cao ngắm cảnh, góc ngang (cinematic).

## 6. Chế độ chụp ảnh

- Dừng game, camera bay tự do trong bán kính giới hạn.
- Chọn dáng chibi (vẫy tay, chữ V, dang tay, ngồi trên xe), khung ảnh, filter, nhãn địa danh.
- Chụp nhóm: chủ phòng bấm "chụp chung", 3 giây đếm ngược, mọi người chọn dáng.
- Ảnh tải về dưới dạng PNG, đồng thời lưu vào album của chuyến đi.

## 7. Chơi nhóm (≤ 10 người)

- Tạo phòng thì nhận mã 6 ký tự, gửi cho bạn để vào.
- Đăng nhập ẩn danh (Supabase Auth anonymous) và đặt nickname.
- Đồng bộ vị trí qua Supabase Realtime Broadcast; danh sách người trong phòng dùng Presence.
- Chat chữ và emoji nhanh (👍 ⛽ 📸 🛑 😴).
- Cảnh báo "bạn X đang tụt lại > 2 km". Nút "tập trung" đưa cả đoàn tới điểm dừng tiếp theo (trừ chế độ Thật).

## 8. Hình ảnh và âm thanh

- Phong cách: 3D chibi low-poly, màu pastel ấm, tỷ lệ đầu to.
- Nguồn asset (theo thứ tự ưu tiên): Kenney, Quaternius (CC0) → model do AI tạo (Meshy, Tripo… gói miễn phí) → ảnh tự chụp ở Hà Giang làm bưu thiếp và màn hình chờ.
- Địa danh nổi bật (Cột cờ, Cổng trời, Nhà Vương) làm model riêng. Phần còn lại sinh ngẫu nhiên: núi đá tai mèo, ruộng bậc thang, ngô, nhà trình tường, cây.
- Âm thanh: tiếng xe máy theo vòng tua, gió, mưa, nhạc nền nhẹ (nguồn CC0).
- Ghi nguồn đầy đủ trong `CREDITS.md`.

## 9. Kỹ thuật dựng thế giới

1. `scripts/fetch-route`: lấy các đoạn đường QL4C từ Overpass, nối thành một polyline, đơn giản hoá bằng Douglas-Peucker.
2. `scripts/fetch-elevation`: lấy độ cao từ AWS Terrain Tiles cho đường và một hành lang rộng khoảng 2 km quanh đường.
3. Chuyển tọa độ lat/lon sang mét theo hệ tọa độ cục bộ (tỷ lệ 1:1, không thu nhỏ).
4. Xuất `packages/content/routes/ha-giang.json`: điểm đường, độ cao, mốc km, các POI.
5. Client chia tuyến thành chunk khoảng 500 m. Mỗi chunk dựng mặt đường (ribbon mesh), địa hình heightmap và cảnh vật bằng instancing với seed cố định. Chỉ giữ các chunk trong khoảng ±1.5 km quanh người chơi.

## 10. Lộ trình MVP (2 tuần)

### Mốc 1, ngày 1–4: Nền móng và lái được xe
- [x] **T01 Khởi tạo monorepo.** pnpm + Turborepo, `apps/web` (Vite + React + R3F + Tailwind), `packages/shared`, `packages/content`; ESLint, Prettier, Vitest, Playwright; các script `dev/test/lint/typecheck/build/format`. *Xong khi:* `pnpm lint && pnpm typecheck && pnpm test && pnpm build` pass, trang web hiện một khối 3D xoay.
- [x] **T02 CI.** GitHub Actions chạy lint, typecheck, test, build cho mỗi PR.
- [x] **T03 Pipeline dữ liệu đường.** Viết `scripts/fetch-route` và `fetch-elevation` cùng lệnh `pnpm data:route`, xuất `ha-giang.json` có Zod schema. *Xong khi:* file JSON hợp lệ, tổng chiều dài thật ≈ 150–190 km, có unit test cho hàm chuyển tọa độ và đơn giản hoá đường.
- [x] **T04 Dựng đường và địa hình theo chunk.** Gồm cả lấy lưới độ cao hành lang ~2 km quanh đường (chuyển từ T03). Ribbon road và heightmap từ dữ liệu thật, cơ chế tải và giải phóng chunk. *Xong khi:* bay camera dọc tuyến không bị giật, vẫn đạt 60fps trên laptop tầm trung.
- [x] **T05 Điều khiển xe máy.** Logic chuyển động trên spline nằm trong `shared` (có test), xe và nhân vật placeholder, xe nghiêng khi vào cua, camera bám theo. *Xong khi:* lái được từ km 0 đến km 10 bằng bàn phím.

### Mốc 2, ngày 5–9: Mô phỏng và nội dung
- [x] **T06 Hệ thống mô phỏng.** Xăng, thể lực, đói, tình trạng xe, thời gian, tiền, 3 mức độ khó, viết thành hàm thuần. *Xong khi:* coverage của `packages/shared/sim` ≥ 90%.
- [x] **T07 HUD.** Đồng hồ tốc độ, xăng, thể lực, giờ trong game, km, mini-map MapLibre có chấm vị trí người chơi.
- [x] **T08 POI và điểm dừng.** 9 điểm dừng ở mục 3, cùng cây xăng, quán ăn, homestay, tiệm sửa xe. Đến gần thì hiện menu tương tác. Có "đi nhanh" giữa các điểm đã mở khóa.
- [x] **T09 Màn chuẩn bị.** Chọn độ khó, xếp balo (giới hạn thể tích và cân nặng), kiểm tra xe, ngân sách.
- [x] **T10 Sự kiện ngẫu nhiên.** Thủng săm, mưa, sương mù Mã Pí Lèng, gặp người địa phương. Đồ trong balo quyết định lựa chọn có sẵn khi gặp sự kiện. Sự kiện định nghĩa bằng dữ liệu.
- [x] **T11 Cảnh vật.** Núi đá, ruộng bậc thang, cây, nhà dọc đường bằng instancing, cùng 4 model địa danh (Cổng trời Quản Bạ, Núi đôi Cô Tiên, Dinh thự họ Vương, Mã Pí Lèng). Bầu trời ngày/đêm, hiệu ứng mưa và sương mù.

### Mốc 3, ngày 10–12: Chụp ảnh và lưu tiến độ
- [x] **T12 Chế độ chụp ảnh.** Như mục 6 (phần chơi một người), tải PNG về và lưu album.
- [x] **T13 Lưu và tải tiến độ.** Lưu vào localStorage (bọc try/catch). Màn tổng kết khi về đích: quãng đường, thời gian, số lần hỏng xe, album ảnh.

### Mốc 4, ngày 12–14 (có thể kéo sang tuần 3): Chơi nhóm và phát hành
- [x] **T14 Supabase.** Auth ẩn danh, nickname, phòng có mã 6 ký tự, Presence.
- [x] **T15 Đồng bộ vị trí.** Broadcast tối đa 5 lần/giây, nội suy, hiển thị nhân vật bạn bè kèm tên trên đầu, cảnh báo tụt lại.
- [x] **T16 Chat và chụp ảnh nhóm.** Chat chữ và emoji nhanh, "chụp chung" có đếm ngược.
- [x] **T17 Phát hành.** Deploy lên Cloudflare Pages, viết `CREDITS.md` và README cách chơi.

## 11. Định nghĩa "MVP thành công"

- Lái từ TP Hà Giang đến Mèo Vạc trong 60–90 phút ở độ khó "Phượt thủ".
- Người từng đi nhận ra được khúc cua Dốc Thẩm Mã và Mã Pí Lèng.
- 3–4 người bạn vào cùng phòng, đi cùng nhau, chat được và chụp được một ảnh nhóm.
- Chi phí hạ tầng bằng 0.

## 12. Ý tưởng sau MVP

Ô tô, xe khách giường nằm, máy bay kết hợp thuê xe · cung Đà Lạt, Hải Vân, Tây Bắc · tuỳ biến nhân vật và xe · bưu thiếp gửi bạn · xuất lịch trình để đi thật. (Mùa hoa, hộ chiếu cột mốc, lofi tự lái, tiếng Anh, rẽ nhánh Lũng Cú và vòng Du Già đã đưa vào Mốc 5.)

## 13. Mốc 5 (sau MVP): Hà Giang trọn vẹn

Người dùng duyệt ngày 2026-11-25. Thứ tự: T22 → T19 → T21 → T20; T18 chạy song song bất kỳ lúc nào.

### Mạng đường (thay cho "một tuyến thẳng")

- Đoạn chính `ha-giang` (TP Hà Giang → Mèo Vạc) **giữ nguyên id và distM** để save cũ, POI và test cũ vẫn đúng. Nhánh là các đoạn (segment) mới, nối nhau tại ngã rẽ (junction). Ngã rẽ được gắn vào giữa một đoạn (không cắt đoạn chính).
- Vị trí xe: `(segmentId, distM, dir)` với `dir = +1` đi xuôi chiều distM, `-1` đi ngược.
- Gần ngã rẽ (~150 m) HUD hiện các hướng (ví dụ "← Lũng Cú | Đồng Văn ↑"); giữ A/D hoặc bấm để chọn; không chọn thì đi tiếp trên đường đang đi (ví dụ vẫn theo QL4C ở ngã rẽ Sà Phìn), hết đường thì theo hướng lệch góc ít nhất.
- Quay đầu: dừng hẳn hoặc chạy ≤ 1,5 m/s (≈ 5 km/h) rồi bấm `U`. Cuối đường cụt xe dừng lại, phải quay đầu.
- Về đích: Mèo Vạc (về bằng xe khách như MVP) hoặc TP Hà Giang sau khi đi vòng Du Già.
- Dữ liệu OSM (điều tra 2026-11-25): rẽ Sà Phìn tại km 128,5 (10,7 km tới ngã ba chung); rẽ ĐT.182B gần Đồng Văn tại km 140,6 (6,9 km qua Ma Lé tới ngã ba chung); ngã ba chung → Cột cờ Lũng Cú 16,3 km (đường cụt). Vòng về Mèo Vạc → Du Già → QL34 → TP Hà Giang 139,3 km. Địa hình tăng ~2,6 MB.

### Task

- [ ] **T18 Tiếng Anh.** T18A: store ngôn ngữ, `t()` đọc locale hiện tại, nút VI/EN ở màn chuẩn bị (nhớ trong localStorage, mặc định theo trình duyệt). T18B: tên/mô tả tiếng Anh cho POI, sự kiện, vật phẩm trong `packages/content` (có Zod schema). *Xong khi:* đổi ngôn ngữ thì mọi màn đổi theo, không thiếu bản dịch.
- [ ] **T22 Mạng đường, rẽ nhánh và quay đầu.**
  - [x] T22B: logic mạng đường thuần trong `packages/shared/src/network` (schema, đi qua ngã rẽ, quay đầu, khoảng cách theo đường, ngã rẽ phía trước). Test trước.
  - [x] T22A: pipeline `pnpm data:network` xuất mạng đường có nhánh Lũng Cú; địa hình phủ nhánh; sông giữ trong 2,2 km quanh đoạn chính và luôn dưới mặt mọi đường; điểm dừng Cột cờ Lũng Cú (bỏ Lô Lô Chải: cách đường 655 m). Test trước.
  - [x] T22C: xe và mô phỏng chạy hai chiều trên mạng đường; save giữ phiên bản 1, thêm trường tuỳ chọn `segmentId`/`dir`/`odometerM` (thiếu thì → đoạn `ha-giang`, `dir = +1`, odometer = distM). Test trước.
  - [ ] T22D: dựng đường, cảnh vật, POI, khoét địa hình cho mọi đoạn quanh người chơi; ngã rẽ liền mạch; mini-map vẽ các nhánh.
    - [x] D1 (M3): chunk đường mọi đoạn theo XY + lookahead theo dir; ngã rẽ không chồng mặt, không hở; đoạn chính xa ngã rẽ giữ y hệt.
    - [x] D2 (M2): khoét địa hình nhận nhiều polyline, không nối giả; worker nhận `{ polylines }`.
    - [x] D3: vẽ xe/camera theo segment và dir; streamer địa hình gửi polylines; readiness không dùng max(distM). Tham số debug `?segment=&dir=`. Adapter API cũ (TerrainStreamer nhận distM, `frontier.require`) chỉ còn cho test cũ: dọn ở D5.
    - [ ] D4: cảnh vật và biển POI theo mạng đường; seed cảnh vật đoạn chính giữ nguyên (ảnh cũ, nhóm thấy giống nhau).
      - [x] D4a (M2): cảnh vật né mọi segment, không nối giả giữa các polyline; ô xa nhánh giữ input cũ từng byte.
      - [ ] D4b (M2): biển POI/điểm dừng gắn segment; cùng segment lọc theo Δdist, khác segment lọc theo XY ≤ 1500 m; biển Cột cờ trên nhánh.
      - [ ] D4c (M3): mô hình Cột cờ Lũng Cú (procedural, chibi); `placeLandmarks` tìm điểm gần nhất trên mọi segment.
    - [ ] D5: mini-map các nhánh, RemoteRiders, e2e + ảnh chụp, đo 60fps.
  - [ ] T22E: HUD chọn hướng, phím `U`; đồng bộ nhóm có `segmentId`/`dir`; cảnh báo tụt lại theo khoảng cách đường; e2e.
  - [ ] T22F: vòng Du Già bằng dữ liệu; điểm dừng Du Già; về đích TP Hà Giang.
- [ ] **T19 Hộ chiếu cột mốc và tài khoản.** Đóng dấu khi tới điểm dừng, lưu Supabase (bảng mới có RLS, schema phải được duyệt trước). Màn tạo tài khoản email + mật khẩu nâng cấp từ tài khoản ẩn danh (giữ nguyên user id) và màn đăng nhập trên máy khác. Người dùng tắt "Confirm email" trên Supabase Dashboard; chưa có quên mật khẩu.
- [ ] **T21 Mùa.** Người chơi chọn mùa ở màn chuẩn bị (mặc định theo tháng thật); chơi nhóm theo chủ phòng. Mỗi mùa có đặc trưng riêng (hoa đào/mận, nước đổ, lúa chín, tam giác mạch, hoa cải vàng): bảng màu, ruộng hoa bằng instancing, sự kiện theo mùa. Thông số mùa là dữ liệu trong `packages/content`.
- [ ] **T20 Lofi tự lái.** Tự lái trên mạng đường (giảm tốc vào cua/dốc, giữ làn, dừng ở điểm dừng), nhạc lofi CC0 phát bằng HTMLAudioElement, phím `L`, không có ở độ khó Thật.
