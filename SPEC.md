# SPEC: Phượt Chibi (tạm)

> Tài liệu thiết kế game và kế hoạch MVP. Claude đọc file này để lập kế hoạch và giao task cho Codex.
> Trạng thái task: `[ ]` chưa làm · `[~]` đang làm · `[x]` xong. Claude cập nhật trạng thái sau mỗi task.

## 1. Tầm nhìn

Game giải trí trên trình duyệt: đi phượt các cung đường thật ở Việt Nam với nhân vật 3D chibi. Đường đi bám theo hình dạng và độ cao thật, nên người từng đi Hà Giang sẽ nhận ra các khúc cua của Mã Pí Lèng. Cảnh vật được cách điệu kiểu chibi, ấm áp, dễ thương. Có thể đi một mình hoặc rủ tối đa 10 người bạn.

**Cảm xúc muốn tạo ra:** "chuyến đi thật nhưng dễ thương". Có lo xăng, có mỏi, có mưa, nhưng cuối cùng được một album ảnh đẹp với bạn bè.

**Ngoài phạm vi MVP:** lái ô tô, máy bay, lái xe khách (xe khách chỉ là cảnh cắt về đích), cung đường khác, voice chat, kiếm tiền, app điện thoại, tiếng Anh.

## 2. Vòng lặp chơi chính

```
Chuẩn bị (chọn độ khó, xếp balo, kiểm tra xe)
   → Lái xe trên đường (quản lý xăng / thể lực / thời tiết)
   → Dừng ở điểm (ngắm cảnh, chụp ảnh, ăn, đổ xăng, nghỉ homestay)
   → Sự kiện ngẫu nhiên (thủng săm, mưa, sương mù, gặp người địa phương)
   → Về đích: bắt xe khách từ Mèo Vạc về TP Hà Giang, nhật ký hành trình và album ảnh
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
| 9 | Mèo Vạc | Đích | Gửi xe, bắt xe khách về TP Hà Giang (cảnh cắt), tổng kết hành trình |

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
- Địa danh nổi bật (Cột cờ, Cổng trời, Núi đôi Cô Tiên, Nhà Vương) làm model riêng. Phần còn lại sinh ngẫu nhiên: núi đá tai mèo, ruộng bậc thang, ngô, nhà trình tường, cây.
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
- [ ] **T09 Màn chuẩn bị.** Chọn độ khó, xếp balo (giới hạn thể tích và cân nặng), kiểm tra xe, ngân sách.
- [ ] **T10 Sự kiện ngẫu nhiên.** Thủng săm, mưa, sương mù Mã Pí Lèng, gặp người địa phương. Đồ trong balo quyết định lựa chọn có sẵn khi gặp sự kiện. Sự kiện định nghĩa bằng dữ liệu. Hoạt động "đi thuyền sông Nho Quế" trong menu điểm dừng Mã Pí Lèng (tốn thời gian + tiền, hồi thể lực, không cần dựng đường xuống bến).
- [ ] **T11 Cảnh vật.** Núi đá, ruộng bậc thang, cây, nhà dọc đường bằng instancing, cùng 4 model địa danh (Cột cờ, Cổng trời Quản Bạ, Núi đôi Cô Tiên, Dinh thự họ Vương). Bầu trời ngày/đêm và hiệu ứng mưa.

### Mốc 3, ngày 10–12: Chụp ảnh và lưu tiến độ
- [ ] **T12 Chế độ chụp ảnh.** Như mục 6 (phần chơi một người), tải PNG về và lưu album.
- [ ] **T13 Lưu và tải tiến độ.** Lưu vào localStorage (bọc try/catch). Về đích ở Mèo Vạc: menu bến xe (vé xe khách + gửi xe máy theo xe, giá trong `economy`), cảnh cắt xe khách về TP Hà Giang, rồi màn tổng kết: quãng đường, thời gian, tiền đã tiêu, số lần hỏng xe, album ảnh.

### Mốc 4, ngày 12–14 (có thể kéo sang tuần 3): Chơi nhóm và phát hành
- [ ] **T14 Supabase.** Auth ẩn danh, nickname, phòng có mã 6 ký tự, Presence.
- [ ] **T15 Đồng bộ vị trí.** Broadcast tối đa 5 lần/giây, nội suy, hiển thị nhân vật bạn bè kèm tên trên đầu, cảnh báo tụt lại.
- [ ] **T16 Chat và chụp ảnh nhóm.** Chat chữ và emoji nhanh, "chụp chung" có đếm ngược.
- [ ] **T17 Phát hành.** Deploy lên Cloudflare Pages, viết `CREDITS.md` và README cách chơi.

## 11. Định nghĩa "MVP thành công"

- Lái từ TP Hà Giang đến Mèo Vạc trong 60–90 phút ở độ khó "Phượt thủ".
- Người từng đi nhận ra được khúc cua Dốc Thẩm Mã và Mã Pí Lèng.
- 3–4 người bạn vào cùng phòng, đi cùng nhau, chat được và chụp được một ảnh nhóm.
- Chi phí hạ tầng bằng 0.

## 12. Ý tưởng sau MVP

Ô tô, xe khách giường nằm, máy bay kết hợp thuê xe · cung Đà Lạt, Hải Vân, Tây Bắc · mùa hoa tam giác mạch và mùa lúa chín · dấu "hộ chiếu" các cột mốc · tuỳ biến nhân vật và xe · bưu thiếp gửi bạn · chế độ thư giãn tự lái kèm nhạc lofi · xuất lịch trình để đi thật.

## 11. Sau MVP (đã ghi nhận, chưa làm)

- Đường nhánh rẽ khỏi tuyến chính rồi quay lại: Cột cờ Lũng Cú (~25 km từ Đồng Văn), bến thuyền Tu Sản trên sông Nho Quế (đi thật xuống bến).
- Lái vòng về TP Hà Giang qua Du Già ("Hà Giang loop") thay cho xe khách.
