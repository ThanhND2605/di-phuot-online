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

Ô tô, xe khách giường nằm, máy bay kết hợp thuê xe · cung Đà Lạt, Hải Vân, Tây Bắc · tuỳ biến xe · bưu thiếp gửi bạn · xuất lịch trình để đi thật. (Mùa hoa, hộ chiếu cột mốc, lofi tự lái, tiếng Anh, rẽ nhánh Lũng Cú và vòng Du Già đã đưa vào Mốc 5; tuỳ biến nhân vật đưa vào Mốc 6.)

## 13. Mốc 5 (sau MVP): Hà Giang trọn vẹn

Người dùng duyệt ngày 2026-11-25. Thứ tự: T22 (T23 C1 làm song song với T22E-1, cần xong trước E3/E4) → T19 → T21 → T20; T18 chạy song song bất kỳ lúc nào.

### Mạng đường (thay cho "một tuyến thẳng")

- Đoạn chính `ha-giang` (TP Hà Giang → Mèo Vạc) **giữ nguyên id và distM** để save cũ, POI và test cũ vẫn đúng. Nhánh là các đoạn (segment) mới, nối nhau tại ngã rẽ (junction). Ngã rẽ được gắn vào giữa một đoạn (không cắt đoạn chính).
- Vị trí xe: `(segmentId, distM, dir)` với `dir = +1` đi xuôi chiều distM, `-1` đi ngược.
- **Lái tự nhiên (duyệt 2026-11-25, thay cho HUD chọn hướng và phím `U`):** xe có hướng riêng; A/D là bẻ lái (bán kính cua theo tốc độ, chậm thì ~2,5–3 m). Quay đầu bằng cách lái vòng cung: hướng xe lệch quá 90° so với đường thì đổi `dir`. Gần như đứng yên vẫn xoay chậm tại chỗ (chống chân dắt xe). Ở ngã rẽ, xe vào nhánh có hướng gần nhất với hướng đầu xe lúc qua điểm giao; không lái thì đi tiếp đường đang đi. Không bấm lái thì xe tự bám đường (hỗ trợ giữ làn; độ khó Thật hỗ trợ yếu hơn). Vị trí xe là toạ độ thế giới, suy ra `(segmentId, distM, dir)` bằng cách chiếu lên đường.
- **Ra ngoài đường ≤ 50 m:** độ cao/độ dốc lấy từ dữ liệu địa hình. Bằng hoặc dốc nhẹ (< 15°): đi chậm, tối đa ~25 km/h. Dốc 15–30°: lên rất chậm, xuống bị trôi. Vách > 35° đi lên = đâm: < 8 km/h chỉ bị chặn, nhanh hơn thì ngã. Gần 50 m: bụi rậm dày dần, xe dừng, HUD gợi ý quay lại đường. Đâm cây, đá, nhà (vị trí theo seed, cả nhóm giống nhau) cũng ngã; làm sau phần vực.
- **Ngã xe theo tốc độ:** < 15 km/h ngã nhẹ (dựng xe ~5 s, độ bền xe giảm nhẹ); 15–35 km/h trầy xước (thể lực giảm, xe giảm vừa, có thể hỏng ngay một bộ phận); > 35 km/h ngã nặng (xe hỏng nặng, chấn thương). **Chấn thương** là trạng thái mới: giảm thể lực tối đa và tốc độ cho đến khi nghỉ homestay hoặc dùng thuốc/băng gạc (vật phẩm mới). Có cảnh ngã (xe đổ, nhân vật lộn, camera rung, màn tối dần) rồi dựng xe tại chỗ. Bạn cùng nhóm thấy trạng thái ngã.
- **Vực:** phát hiện khi phía trước hụt sâu > ~3 m trong 2 m hoặc dốc xuống > 40°. Cảnh báo trước ~5 m (rung xe, tiếng sỏi, chữ "Vực sâu!"). Có tường hộ lan đá thấp và cọc tiêu ở đoạn sát vực (tự nhận từ địa hình); đâm tường ở tốc độ cao cũng ngã. Dễ: rào mềm vô hình, không rơi được. Phượt: rơi thì có hoạt cảnh cứu hộ của người dân bản (mất 2–3 giờ trong game, tiền kéo xe và sửa, xe hỏng nặng, chấn thương nặng), chơi tiếp từ mép đường gần nhất. Thật: cứu hộ đắt và lâu hơn; đang chấn thương nặng mà rơi tiếp thì kết thúc chuyến ở màn tổng kết.
- Cuối đường cụt xe dừng lại, phải quay đầu.
- Về đích: Mèo Vạc (về bằng xe khách như MVP) hoặc TP Hà Giang sau khi đi vòng Du Già.
- Dữ liệu OSM (điều tra 2026-11-25): rẽ Sà Phìn tại km 128,5 (10,7 km tới ngã ba chung); rẽ ĐT.182B gần Đồng Văn tại km 140,6 (6,9 km qua Ma Lé tới ngã ba chung); ngã ba chung → Cột cờ Lũng Cú 16,3 km (đường cụt). Vòng về Mèo Vạc → Du Già → QL34 → TP Hà Giang 139,3 km. Địa hình tăng ~2,6 MB.

### Task

- [x] **T18 Tiếng Anh.** T18A: store ngôn ngữ, `t()` đọc locale hiện tại, nút VI/EN ở màn chuẩn bị (mặc định tiếng Việt; nhớ lựa chọn EN/VI). T18B: tên/mô tả tiếng Anh cho POI, sự kiện, vật phẩm trong `packages/content` (có Zod schema). *Xong khi:* đổi ngôn ngữ thì mọi màn đổi theo, không thiếu bản dịch. Xong 2026-12-03: T18B tên tiếng Anh không dấu cho 11 điểm dừng trong `packages/content/src/place-names.ts` (schema ở shared), tên POI OSM giữ nguyên và thêm nhãn loại tiếng Anh ("Restaurant · …"), biển 3D/menu/HUD/ảnh chụp/cảnh báo tụt đoàn đổi theo ngôn ngữ ngay, test mọi key sự kiện/vật phẩm/hoạt cảnh có đủ vi+en và bản EN không còn chữ có dấu (8bc01a9..). Schema bikes/economy/items chuyển sang shared.
- [x] **T22 Mạng đường, rẽ nhánh và quay đầu.** Review chéo cuối mốc (2026-12-02, Codex `adversarial-review --base d93080d`): 3 phát hiện đều đúng và đã sửa: một bước mô phỏng vượt qua vùng hỏi xe khách 5 m ở ngã ba Mèo Vạc (test 3879fd8, code aed46e0); tiến độ chặng về 787 m sau vòng tụt khiến người dẫn đầu bị báo tụt lại, gói tin thêm `loopVisited` (test ade1997, code dd5c258); hoạt cảnh bị hạ còn ~5 FPS (3d83d72).
  - [x] T22B: logic mạng đường thuần trong `packages/shared/src/network` (schema, đi qua ngã rẽ, quay đầu, khoảng cách theo đường, ngã rẽ phía trước). Test trước.
  - [x] T22A: pipeline `pnpm data:network` xuất mạng đường có nhánh Lũng Cú; địa hình phủ nhánh; sông giữ trong 2,2 km quanh đoạn chính và luôn dưới mặt mọi đường; điểm dừng Cột cờ Lũng Cú (bỏ Lô Lô Chải: cách đường 655 m). Test trước.
  - [x] T22C: xe và mô phỏng chạy hai chiều trên mạng đường; save giữ phiên bản 1, thêm trường tuỳ chọn `segmentId`/`dir`/`odometerM` (thiếu thì → đoạn `ha-giang`, `dir = +1`, odometer = distM). Test trước.
  - [x] T22D: dựng đường, cảnh vật, POI, khoét địa hình cho mọi đoạn quanh người chơi; ngã rẽ liền mạch; mini-map vẽ các nhánh.
    - [x] D1 (M3): chunk đường mọi đoạn theo XY + lookahead theo dir; ngã rẽ không chồng mặt, không hở; đoạn chính xa ngã rẽ giữ y hệt.
    - [x] D2 (M2): khoét địa hình nhận nhiều polyline, không nối giả; worker nhận `{ polylines }`.
    - [x] D3: vẽ xe/camera theo segment và dir; streamer địa hình gửi polylines; readiness không dùng max(distM). Tham số debug `?segment=&dir=`. Adapter API cũ (TerrainStreamer nhận distM, `frontier.require`) chỉ còn cho test cũ: dọn ở D5.
    - [x] D4: cảnh vật và biển POI theo mạng đường; seed cảnh vật đoạn chính giữ nguyên (ảnh cũ, nhóm thấy giống nhau).
      - [x] D4a (M2): cảnh vật né mọi segment, không nối giả giữa các polyline; ô xa nhánh giữ input cũ từng byte.
      - [x] D4b (M2): biển POI/điểm dừng gắn segment; cùng segment lọc theo Δdist, khác segment lọc theo XY ≤ 1500 m; biển Cột cờ trên nhánh.
      - [x] D4c (M3): mô hình Cột cờ Lũng Cú (procedural, chibi); `placeLandmarks` tìm điểm gần nhất trên mọi segment.
    - [x] D5: mini-map các nhánh, RemoteRiders, e2e + ảnh chụp. Fps headless (SwiftShader) chỉ 3–7 nên 60fps kiểm bằng chơi thử; broadcast segmentId/dir để ở E5.
  - [x] T22E: lái tự nhiên, ra ngoài đường, ngã xe, vực (xem mục Mạng đường ở trên).
    - [x] E1 (M3, test trước): lái có hướng, quay đầu bằng vòng cung, rẽ theo hướng đầu xe, hỗ trợ giữ làn, vị trí theo toạ độ thế giới.
    - [x] E2 (M2/M3, test trước): ra ngoài đường ≤ 50 m: độ cao/độ dốc địa hình trong logic thuần, giảm tốc, chặn ở 50 m. Xong: 4d06d52/8532483 (logic), task C (độ cao địa hình đã khoét trong game, vẽ xe theo mặt đất, e2e `offroad`). Va chạm `impact` mới được lưu, xử lý ở E3; HUD gợi ý quay lại đường để E3.
    - [x] E3: ngã xe theo tốc độ, trạng thái chấn thương, vật phẩm thuốc/băng gạc, cảnh ngã, camera. Xong: bf24fc0/790f776 (logic, test trước), 3bc1314 (gắn vào game + HUD), task C2 (hoạt ảnh ngã, camera rung, màn tối, gợi ý bụi rậm). Thuốc/băng gạc dùng lại vật phẩm `first-aid` có sẵn. Bạn cùng nhóm thấy trạng thái ngã: để E5.
    - [x] E4: vực: phát hiện, cảnh báo, tường hộ lan và cọc tiêu, cứu hộ, quy tắc theo độ khó. Phát hiện/rào/rơi/cứu hộ (2f3b367, d50cfca), luật theo độ khó (0ec8c9b), gắn vào game + cảnh báo "Vực sâu!" + màn cứu hộ tạm + tổng kết khi Thật kết thúc chuyến (7abe2ee, debug `?cliff=<n>`). Tường đá + cọc tiêu (E4-E): phát hiện và va chạm (4bd4f42, 4a7e173, ee893ba), dữ liệu offline `pnpm data:guardrails` → `packages/content/guardrails/ha-giang.json` (b8b6c7f, cf6d03b, 6c2cdc1: 240 đoạn, 4,75 km), vẽ instanced + nối `ctx.guardRail` (d35c212, debug `?wall=1`). Chuyển sang việc khác: chơi thử xem tường có đủ/thừa ở đèo Mã Pí Lèng.
    - [x] E5: đồng bộ nhóm có `segmentId`/`dir`/hướng xe/trạng thái ngã; cảnh báo tụt lại theo khoảng cách đường; e2e; checklist chơi thử. Người dùng chốt 2026-11-27: người dẫn đầu = đi xa nhất tính theo đường từ điểm gốc, ai cách người dẫn đầu > 2 km theo đường (kể cả nhánh) bị báo; bạn bè thấy rõ việc đang làm. Xong: test trước fa73fad + logic 9e210cb (gói tin thêm segmentId/dir/x/y/heading/activity/crashTier, nội suy không trộn distM giữa hai đoạn, tụt lại theo `networkDistanceM`), test trước d6469eb + adapter 7ac20e1 (gửi gói tin mới, cảnh báo theo đường, hàng đợi sự kiện ngã/cứu hộ), 871d78c (hoạt cảnh khai báo `groupActivity`), c455a71 (vẽ bạn theo toạ độ và hướng, hoạt ảnh ngã, dòng "Đang ăn/Ngã xe/…" dưới tên), d94f814 (HUD báo "Lan vừa ngã xe!"). Gói tin mới không đọc được ở client bản cũ (schema strict): cả nhóm cần cùng phiên bản. Vòng Du Già (T22F) sẽ cần đổi cách tính người dẫn đầu (về lại TP Hà Giang thì khoảng cách từ gốc giảm).
    - [x] E6: đâm cây, đá, nhà ngoài lề đường. Cây, nhà, núi đá và ruộng bậc thang là vật cản cứng: đâm vào thì ngã theo 3 mức tốc độ, banner ghi đâm vào gì; sượt nhẹ thì trượt theo mép. Ruộng ngô làm xe chậm còn 12 km/h, không gây ngã. Vật cản lấy đúng các khối cảnh đang vẽ (kể cả khi máy yếu giảm chi tiết). Debug `?tree=1`.
  - [x] T22F: vòng Du Già bằng dữ liệu; điểm dừng Du Già; về đích TP Hà Giang. Người dùng chốt 2026-11-27: tới Mèo Vạc thì hỏi (về xe khách kết thúc chuyến / đi tiếp vòng); đi nhóm mỗi người tự chọn, người đã về đích không tính vào cảnh báo tụt lại. Xong (chờ e2e): segment `vong-du-gia` 137,15 km qua ĐT.176 + QL34, junction `nga-ba-meo-vac` (cuối đoạn chính) và `nga-ba-ql34` (đoạn chính km 0,79), điểm dừng Du Già km 69,77; tạo lại network/terrain (+2,1 MB)/water (sông vẫn chỉ trong 2,2 km quanh đoạn chính)/guardrails (91a8e98, c016b80). Logic chuyến đi `packages/shared/src/trip` + `haGiangTrip`: hỏi ở cuối đoạn chính, về đích khi về km 0 đi ngược sau khi đã vào vòng, tiến độ chặng bỏ junction đóng vòng; save thêm `ride.loopVisited`, `stats.finishKind` (5a9be54, 141a912, d3a4ea4). Hộp chọn + tiêu đề tổng kết vòng (cab29d6). POI theo segment: vòng có 11 xăng/33 ăn/18 ngủ/14 sửa xe (e5b2077, 8035e4e, 2073b3f). Nhóm: hoạt động 'finished', người dẫn đầu theo tiến độ chặng (cd8bd3e, c1f3e61). Rẽ gắt ở ngã ba (QL34 về TP Hà Giang ~106°): trong 30 m quanh junction, xe ra khỏi mặt đường mà đang nằm trên đường khác cùng junction thì nhập vào đường đó (test f00aca0, code 1edbb46). e2e `trip-finish.e2e.ts` (35713e5); summary/poi-markers e2e cập nhật theo hộp chọn và POI vòng (b7a5b30); toàn bộ e2e 134/135 (save.e2e:44 có từ trước). Đã biết: độ khó Dễ — dừng hẳn ở ngã ba QL34 rồi quay xe thì hỗ trợ làn kéo xe về vòng (vừa chạy vừa bẻ lái thì được); tiệm sửa xe trên vòng cách nhau tới 79 km (OSM thưa); 787 m cuối sau vòng có tiến độ chặng thấp (đã sửa dd5c258).
- [x] **T23 Hoạt cảnh (duyệt 2026-11-25).** Những khoảng thời gian trôi qua có một đoạn hoạt cảnh ngắn cho sinh động; người chơi bấm "Bỏ qua" (hoặc Space/Esc) để qua ngay. Kết quả (thời gian, tiền, chỉ số) do mô phỏng quyết định trước; hoạt cảnh chỉ để xem, bỏ qua không đổi kết quả. Hoạt cảnh là dữ liệu trong `packages/content` (Zod schema): các cảnh quay (thời lượng, đường camera quanh người chơi, nhân vật và đạo cụ, động tác, phụ đề theo khoá i18n). NPC người dân bản chibi và đạo cụ dựng bằng code. Khi chơi nhóm, hoạt cảnh chỉ chạy ở máy mình; bạn bè thấy mình đang bận.
  - [x] C1 (M3): bộ phát hoạt cảnh: schema, player trong `apps/web`, ẩn HUD, tạm dừng mô phỏng, nút Bỏ qua, e2e + ảnh chụp. Xong: da27725 (schema), 362cd9b (NPC + sân khấu), C1b-2 (gắn vào game, `?cutscene=<id>` để debug). Còn: biển POI có thể lọt khung hình; tạm ẩn ghi nguồn OSM trong vài giây hoạt cảnh.
  - [x] C2 (M3): hoạt cảnh mẫu: mua ngô nướng ven đường, sơ cứu/chăm sóc chấn thương, người dân kéo xe lên từ vực, sửa xe. Gắn vào các hành động có sẵn (ăn ở điểm dừng, sửa xe, ngủ homestay) và các sự kiện mới của T22E. Người dùng chốt 2026-11-26: thêm cảnh ngủ homestay (biến thể được chăm sóc khi đang chấn thương), lần nào cũng chiếu. Xong: ánh sáng đêm/rạng sáng + đạo cụ + người chơi đi bộ (670181b), hàng đợi hoạt cảnh theo hành động (92f96a7), 6 cảnh `ngo-nuong`, `so-cuu`, `keo-xe`, `sua-xe`, `ngu-homestay`, `ngu-homestay-cham-soc` (eecf899), kéo xe thay màn cứu hộ 4 s, xe về đường trước khi lưu (sửa lỗi reload giữa cứu hộ), ẩn biển POI khi chiếu (01a2d87), bắp ngô cầm tay (cbb5851).
- [x] **T19 Hộ chiếu cột mốc và tài khoản.** Đóng dấu khi tới điểm dừng, lưu Supabase (bảng mới có RLS, schema phải được duyệt trước). Màn tạo tài khoản email + mật khẩu nâng cấp từ tài khoản ẩn danh (giữ nguyên user id) và màn đăng nhập trên máy khác. Người dùng tắt "Confirm email" trên Supabase Dashboard; chưa có quên mật khẩu.
- [x] **T21 Mùa.** Người chơi chọn mùa ở màn chuẩn bị (mặc định theo tháng thật); chơi nhóm theo chủ phòng. Mỗi mùa có đặc trưng riêng (hoa đào/mận, nước đổ, lúa chín, tam giác mạch, hoa cải vàng): bảng màu, ruộng hoa bằng instancing, sự kiện theo mùa. Thông số mùa là dữ liệu trong `packages/content`.
  Người dùng chốt 2026-12-04: 6 mùa theo tháng: `hoa-dao` (T1–3), `nuoc-do` (T4–6), `he-lua-xanh` (T7–8), `lua-chin` (T9), `tam-giac-mach` (T10–11), `hoa-cai` (T12). Mùa đổi: bảng màu, ruộng hoa instanced (lượt vẽ và seed riêng, cảnh vật cũ giữ nguyên vị trí), cây nở hoa mùa xuân, sự kiện theo mùa, xác suất mưa (15/35/50/25/15/10 %) và hệ số sương (×1,3 ở hoa-dao, hoa-cai), hệ số hao thể lực khi rét (hoa-dao ×1,15, hoa-cai ×1,2; chỉ áp vào mức hao), giá ngủ/ăn mùa cao điểm (hoa-dao ×1,3/×1,1, tam-giac-mach ×1,4/×1,2, hoa-cai ×1,2/×1). Nhóm: cột `rooms.season_id` (migration), `create_room(p_difficulty, p_season default null)`, thiếu mùa thì theo tháng giờ Việt Nam. Save thêm `seasonId` tuỳ chọn (thiếu → theo tháng hiện tại). "Thời tiết thật" chỉ bật khi mùa chọn trùng tháng hiện tại. Ngoài phạm vi: độ dài ngày theo mùa, áo ấm.
  - [x] S1 (M2): schema mùa + `seasonForMonth` (shared), dữ liệu 6 mùa (content). Test trước.
  - [x] S2 (M2): thời tiết, thể lực, giá theo mùa; save `seasonId`. Test trước.
  - [x] S3 (M2): sự kiện có `seasons` tuỳ chọn, mỗi mùa ≥ 1 sự kiện riêng. Test trước.
  - [x] S4 (M2): migration `rooms.season_id`, RoomSchema, room-transport, vào nhóm/vào lại theo mùa phòng.
  - [x] W (M2): nối mùa vào phiên chơi (thời tiết, rét, giá ăn/ngủ cả lúc tính tiền lẫn menu, sự kiện, save, mùa phòng; vào lại phòng lệch mùa bị từ chối).
  - [x] S5 (M2): chọn mùa ở màn chuẩn bị, lobby hiện mùa, i18n, e2e.
  - [x] S6 (M3): hình ảnh theo mùa (màu đất, ruộng bậc thang, cây nở hoa, ruộng hoa instanced), ảnh chụp e2e mỗi mùa.
- [x] **T20 Lofi tự lái.** Tự lái trên mạng đường (giảm tốc vào cua/dốc, giữ làn, dừng ở điểm dừng), phím `L`, không có ở độ khó Thật; trình phát nhạc riêng phát bằng HTMLAudioElement.
  Người dùng chốt 2026-12-05: tự lái ở ngã rẽ đi tiếp đường đang đi (A/D gần ngã rẽ để rẽ); tới điểm dừng thì phanh dừng hẳn và tắt tự lái, bấm L đi tiếp (điểm vừa dừng không dừng lại); tới Mèo Vạc tắt tự lái, hộp chọn như cũ. Khi tự lái: A/D bẻ lái tạm thời rồi giữ làn mới; W/S, ngã xe, hết xăng, hoạt cảnh, menu điểm dừng, ra ngoài đường thì tắt. Đi nhóm vẫn dùng được. Nhạc tách khỏi tự lái, mở bất cứ lúc nào (phím `M`/nút HUD, mọi độ khó), không lưu bài trong repo, không có khung video: 3 nguồn — tìm bài trên Jamendo API (`VITE_JAMENDO_CLIENT_ID`, ghi tên tác giả bài đang phát), đài radio lofi qua Radio Browser API (chỉ luồng https), file nhạc trên máy (chỉ phát tại máy, không tải lên). Bỏ ZingMP3 (không có API công khai) và YouTube (bắt buộc hiện khung video).
  - [x] A1 (M2): test chấp nhận logic tự lái (shared + chạy thử trên dữ liệu thật). Test trước.
  - [x] A2 (M2): logic tự lái thuần `packages/shared/src/ride/autopilot.ts`.
  - [x] M-A (M2): schema + hàm thuần cho Radio Browser/Jamendo (shared).
  - [x] M-B (M2): trình phát HTMLAudioElement + client Radio Browser/Jamendo (web).
  - [x] W (M2): nối tự lái vào game (phím L, HUD, luật tắt), e2e.
  - [x] M-C (M2): bảng nhạc (3 tab), i18n, e2e.
  - [x] Sửa sau adversarial review: giữ phanh sau khi tới điểm, chỉ bỏ qua điểm vừa dừng, Mèo Vạc mở hộp chọn ngay; hạn khởi động/chững luồng nhạc.
- [ ] **T24 Nhạc YouTube (thử nghiệm).** Người dùng chốt 2026-12-08 (thay phần nhạc của T20): bỏ Jamendo (gần như không có nhạc Việt), file nhạc trên máy và đài lofi mặc định; chỉ giữ radio Việt Nam qua Radio Browser (`countrycode=VN`, chỉ luồng https); thêm YouTube bằng cách dán link video/playlist (không API key, không tìm trong game), phát qua YouTube IFrame Player API (youtube-nocookie). Điều khoản YouTube bắt khung video luôn hiện ≥ 200×200 khi đang phát: khung nổi ở góc trên phải, có nút ✕; danh sách Mix tự động (`list=RD…`) bị bỏ, chỉ phát video.
  - [x] YA (M2): test chấp nhận đọc link YouTube + radio VN. Test trước.
  - [x] YB (M2): code shared + xoá Jamendo/file/lofi.
  - [x] YC (M2): trình phát YouTube (IFrame API).
  - [x] YD (M3): bảng nhạc 2 tab, khung YouTube góc trên phải, i18n, e2e.
  Người dùng chốt thêm 2026-12-08: tìm bài YouTube theo tên qua Supabase Edge Function `youtube-search` (key `YOUTUBE_API_KEY` là secret trên server; kết quả lưu sẵn 7 ngày trong bảng mới; mỗi người tối đa 10 lần tìm/ngày theo giờ Việt Nam; hết lượt hoặc hết hạn mức thì dùng ô dán link). Danh sách phát chỉ gồm bài YouTube: thêm nhiều bài, xoá, sắp xếp bằng nút ↑↓ và kéo thả (máy tính), lưu trên máy (localStorage), lặp lại danh sách, nút trộn (một lần, bài đang phát lên đầu). Giao diện nhạc tối giản kiểu YouTube Music: nút chỉ có icon, rê chuột hiện chữ giải thích.
  - [x] SA (M2): test chấp nhận danh sách phát + tìm bài (shared). Test trước.
  - [x] SB (M2): code shared cho SA.
  - [x] SC (M2): migration bảng lưu kết quả/lượt tìm + Edge Function + client gọi qua `lib/supabase.ts`.
  - [x] SD (M2): trình phát chạy theo danh sách (hết bài sang bài kế, lặp, lưu máy).
  - [x] SE (M3): giao diện tối giản icon + tooltip, kết quả tìm, danh sách kéo thả, e2e.
  Rủi ro chấp nhận (người dùng chốt 2026-12-08 sau review): một người có thể tạo nhiều tài khoản ẩn danh để vượt giới hạn 10 lần tìm/ngày. Không mất tiền (hạn mức miễn phí của Google); tệ nhất hạn mức chung ~100 lần tìm/ngày hết sớm và cả nhóm dùng ô dán link tới 15:00 hôm sau. Không giới hạn theo IP vì game chỉ chơi với nhóm bạn.

## 14. Mốc 6: Nhân vật, giao diện gọn và đi đôi

Người dùng đề xuất và **duyệt 2026-12-08**. Câu hỏi thiết kế đã chốt cùng ngày (ghi trong từng task). Cũng đã duyệt: "điểm hồ sơ" = các điểm đóng dấu hộ chiếu (T19); điểm thuê xe ở TP Hà Giang, Yên Minh, Đồng Văn, Mèo Vạc; xe quay lại đón thì ghép lại được; mất kết nối không tính là xuống xe.

**Thứ tự đề xuất:** T24 và T25 (nhạc nhóm, nhánh `feat/group-music`) xong và merge → T26 → T27 → T28 → T29 → T30 (H1) → T31. T32 chạy song song từ sau T28; T30 H2 (hoạt cảnh điểm hộ chiếu) làm sau T32 G3 (sửa `world/`, không đụng `hud/`).

Lý do:
- **T26 trước tiên:** là bug, nhỏ, và T31 (hai người, hai thanh thể lực) dùng lại thanh thể lực và thông báo HUD. Sửa trước để không nhân đôi lỗi.
- **T27 tiếp:** nhỏ, chỉ logic thuần + dữ liệu, ít rủi ro; làm nhanh trong lúc chờ chốt thiết kế UI.
- **T28 trước T29/T31:** T29 và T31 đều thêm nút mới (đổi lái, nhân vật). Có mục Cài đặt và bố cục gọn trước thì nút mới vào đúng chỗ, không phải làm lại HUD. T28 sửa `Hud.tsx` nên phải đợi T24 (đang sửa `hud/`) merge.
- **T29 trước T30/T31:** hoạt cảnh mới và người ngồi sau đều cần nhân vật đã có giới tính, màu trang phục.
- **T31 cuối:** lớn nhất, chạm mô phỏng, save, đồng bộ nhóm (hai người chơi thật chung một xe), thêm đi bộ, người hỗ trợ và điểm thuê xe.
- **T30 H2 sau T32 G3:** cảnh quay tại điểm hộ chiếu cần model công trình của điểm đó, làm trước thì phải dựng lại.
- **T32 song song:** chủ yếu là model 3D, tách biệt với HUD và mô phỏng.

### Task

- [x] **T26 Sửa lỗi HUD sau va chạm và sửa xe.** Người dùng chốt 2026-12-08, hai lỗi:
  - **Thanh thể lực sai:** sau khi đâm, số hiện 60% nhưng thanh xanh vẫn gần đầy. Nguyên nhân khả dĩ: `ResourceBar` trong `apps/web/src/hud/Hud.tsx` tính độ dài thanh theo **trần chấn thương** (`INJURY_MAX_STAMINA`) thay vì 100, nên 60/65 hiện thành ~92%. Sửa: thanh luôn tính trên thang 100 (khớp với số), vẽ thêm vạch/vùng mờ cho phần bị chấn thương chặn để người chơi hiểu vì sao không hồi đầy. Cảnh báo thấp vẫn theo giá trị thật.
  - **Thông báo hỏng xe không tắt sau khi sửa:** nguyên nhân khả dĩ: `Alerts` trong `Hud.tsx` hết lỗi xe thì rơi về sự kiện gần nhất trong `recentEvents`, mà sự kiện đó vẫn là `breakdown`, nên vẫn hiện "hỏng xe". Sửa: sửa xong (ở tiệm hoặc bằng đồ trong balo) thì không còn thông báo hỏng xe; thông báo sự kiện cũ không hiện lại mãi.
  - [x] B1 (M2, test trước): test cho cả hai lỗi (thanh khớp số trên thang 100 khi có chấn thương; sửa xe xong thì mất thông báo hỏng xe, kể cả khi sự kiện cuối là `breakdown`), rồi sửa. Ảnh chụp e2e HUD lúc chấn thương. Kiểm thêm: một va chạm chỉ trừ thể lực một lần; property test "thể lực luôn trong [0, trần]".
- [x] **T27 Giá ăn và homestay dao động.** Thay giá cố định trong `packages/content/src/economy.ts` bằng khoảng giá `[min, max]` cho từng món ăn và từng homestay (mặc định từ giá hiện tại ±20%). Giá xăng, sửa xe giữ nguyên.
  - Giá sinh bằng hàm thuần trong `shared`, seed = (seed chuyến/phòng, id điểm dừng, ngày trong game, id món): cùng quán cùng ngày thì cùng giá, cả nhóm thấy giống nhau, tải lại trang không đổi giá. Sang ngày mới giá có thể khác.
  - Hệ số giá theo mùa (T21) vẫn nhân sau khi sinh giá. Làm tròn tới 5.000đ. Menu hiện đúng số tiền sẽ bị trừ.
  - Save cũ vẫn đọc được.
  - Người dùng chốt 2026-12-09: một khoảng giá chung cho mọi homestay (200–300k; mỗi nhà ra giá riêng nhờ id điểm dừng trong seed); bỏ `seasonalEconomy`. Khoảng món: cơm/phở 40–60k, thắng cố 65–95k, cháo ấu tẩu 30–50k, trà 10–20k.
  - [x] P1 (M2): test chấp nhận (giá luôn trong khoảng, cùng seed cùng giá, khác ngày có thể khác, làm tròn, mùa). Test trước.
  - [x] P2 (M2): code shared + content + nối vào menu và tính tiền.
- [x] **T28 Giao diện gọn và Cài đặt.**
  - Đồng hồ tốc độ là trung tâm. Xăng, thể lực, đói, khát thành **icon nhỏ gắn quanh công tơ mét** (⛽, ⚡, 🍜, 💧 hoặc icon vẽ riêng cùng phong cách), mỗi icon có vòng/vạch mức và đổi màu xanh → vàng → đỏ; nhấp nháy khi thấp. Rê chuột hoặc chạm giữ thì hiện số. Bỏ các thanh dài hiện tại.
  - Các nút chức năng (balo, bản đồ, chụp ảnh, nhạc, chat, đổi camera, tự lái, ...) gom vào một menu. Thêm mục **Cài đặt (⚙)** để người chơi chọn nút nào ghim ra màn hình; mặc định chỉ ghim vài nút hay dùng. Lưu lựa chọn trên máy. Phím tắt vẫn dùng được dù nút không ghim.
  - Icon dễ hiểu, mỗi nút có tooltip; văn bản qua i18n (vi, en).
  - Người dùng chốt 2026-12-09: mặc định ghim Balo, Chụp ảnh, Nhạc, Chat (Chat chỉ khi đi nhóm), nút ghim **chỉ hiện icon kèm phím tắt** (Balo thêm phím B). Mọi phím tắt vẫn chạy. Menu có mục **Bản đồ** mở **bản đồ lớn** xem bạn cùng nhóm đang ở đâu, có **tên từng người** trên bản đồ; tên trên đầu nhân vật trong 3D thu nhỏ lại (nhỏ nhưng đủ đọc). Cài đặt gồm chọn nút ghim, khôi phục mặc định và đổi ngôn ngữ Việt/Anh ngay lúc chơi.
  - [x] U1a (M3): cụm đồng hồ tốc độ + 4 icon vòng mức quanh công tơ mét, bỏ thanh dài; ảnh chụp e2e desktop và điện thoại.
  - [x] U1b (M3): menu ☰ + Cài đặt (ghim, ngôn ngữ, lưu trên máy) + nút ghim dạng icon (Balo, Ảnh, Tự lái); e2e + ảnh chụp.
  - [x] U3 (M2): bản đồ lớn (mục Bản đồ trong menu) có tên bạn cùng nhóm; thu nhỏ tên trên đầu nhân vật; e2e.
  - [x] U2 (M2): áp dụng cho các nút/màn còn lại theo mẫu U1; e2e.
- [x] **T29 Tuỳ biến nhân vật.** Ở màn chuẩn bị có mục Nhân vật: chọn **nam/nữ**, **kiểu tóc**, **kiểu mũ bảo hiểm**, màu áo, màu quần, màu mũ (bảng màu cố định, khoảng 8 màu pastel), xem trước nhân vật xoay. Người dùng chốt 2026-12-08: có cả kiểu tóc và kiểu mũ. Đề xuất số lượng: 4 kiểu tóc mỗi giới, 3 kiểu mũ (nửa đầu, 3/4, mũ phượt có kính).
  - Ngoại hình là dữ liệu có Zod schema trong `shared`; lưu trên máy và trong save.
  - Chơi nhóm: gửi ngoại hình qua Presence khi vào phòng hoặc khi đổi (không gửi mỗi khung hình); bạn bè thấy đúng nhân vật của nhau. Không thêm bảng DB.
  - Cùng một ngoại hình dùng cho lúc lái, hoạt cảnh, chế độ chụp ảnh và ảnh nhóm.
  - Người dùng chốt 2026-12-12: dựng **procedural** bằng khối hình như `RiderModel` (không GLB); **tháo mũ khi đứng** (tạo dáng chụp ảnh, hoạt cảnh đứng), lúc lái và lúc ngã vẫn đội mũ, nên mỗi kiểu tóc có hai dạng (dưới mũ, tháo mũ); **chỉ đổi nhân vật ở màn chuẩn bị** (cả phòng chờ nhóm trước khi xuất phát), không đổi lúc đang chơi.
  - Claude chốt chi tiết (đổi được nếu người dùng muốn): tóc nam `crew`, `side-part`, `spiky`, `curly`; tóc nữ `bob`, `ponytail`, `long`, `twin-buns`; mũ `half`, `three-quarter`, `adventure`; 8 màu pastel theo id (không nhận mã màu tự do qua mạng). Đổi giới tính thì tóc về kiểu đầu tiên của giới mới. Lựa chọn trên máy là nguồn chính (tiếp tục chuyến cũ cũng dùng lựa chọn hiện tại; save chỉ là bản dự phòng khi máy không còn lựa chọn). Bạn dùng bản cũ không gửi ngoại hình thì hiện ngoại hình suy từ userId; ngoại hình hỏng trong Presence bị bỏ qua nhưng vẫn giữ người đó trong phòng. Xe và balo giữ màu như cũ; chấm bạn trên bản đồ lấy màu áo.
  - [x] K1a (M2): test chấp nhận schema ngoại hình, save, Presence. Test trước.
  - [x] K1b (M2): code shared cho K1a.
  - [x] K2 (M3): `RiderModel` nhận ngoại hình (nam/nữ, tóc hai dạng, mũ, màu), tháo mũ khi đứng; xem trước xoay; trang debug lưới nhân vật; ảnh chụp e2e.
  - [x] K3a (M2): mục Nhân vật ở màn chuẩn bị (chọn, xem trước, lưu máy, ghi save), i18n, e2e.
  - [x] K3b (M2): dùng ngoại hình cho xe mình, hoạt cảnh, chụp ảnh.
  - [x] K3c (M2): Presence gửi ngoại hình khi vào phòng/đổi; bạn bè thấy đúng nhân vật (3D, ảnh nhóm, bản đồ); e2e nhóm.
- [ ] **T30 Hoạt cảnh nghỉ ngơi, đổ xăng, ăn uống.** Dùng bộ phát hoạt cảnh của T23. Hiện có `nghi-chan` trong `packages/content/src/cutscenes.ts` nhưng chưa gắn vào hành động nào; ăn và đổ xăng chưa có hoạt cảnh.
  - Đổ xăng: nhân viên bơm, đồng hồ cột bơm chạy số. Ăn: ngồi bàn quán, bát bốc khói, khác nhau theo món (phở/cơm, thắng cố, cháo ấu tẩu). Nghỉ: gắn `nghi-chan` vào hành động nghỉ chân.
  - Mỗi hoạt cảnh 3–8 giây, bỏ qua được như T23; chỉ là trình diễn, không đổi tiền/thời gian/chỉ số. Chơi nhóm: chỉ người thực hiện xem.
  - Người dùng chốt 2026-12-13: mỗi món có cảnh riêng: `an-com-pho`, `an-thang-co`, `an-chao-au-tau`, và **Trà** có cảnh `uong-tra` (ngồi bàn, ấm chén bốc khói); bản đồ món → cảnh là dữ liệu `mealCutscenes` trong `packages/content`. Cảnh `ngo-nuong` giữ trong dữ liệu nhưng không gắn vào món nào. Đổ xăng phát cảnh `do-xang` **mọi lần đổ** (cả "Đổ đầy" và "+1 lít"). Chơi nhóm: thêm trạng thái riêng `refueling` ("Đang đổ xăng") và `resting` ("Đang nghỉ chân") vào đồng bộ nhóm; ăn/uống trà là `eating`. Hành động thất bại (thiếu tiền, không có hàng) thì không phát cảnh.
  - [x] H1 (M3): ba hoạt cảnh + gắn vào hành động; e2e + ảnh chụp.
    - [x] H1a-1 (M2): test chấp nhận shared + content (trạng thái nhóm mới, schema, 5 cảnh mới, `mealCutscenes`). Test trước.
    - [x] H1a-2 (M2): test chấp nhận sim-session (đổ xăng/ăn/nghỉ gắn đúng cảnh, không đổi kết quả mô phỏng, trạng thái nhóm). Test trước.
    - [x] H1b (M3): dựng 5 cảnh + đạo cụ (cột bơm có đồng hồ chạy số, bàn ghế quán, món ăn bốc khói, ấm trà); e2e ảnh chụp.
    - [x] H1c (M2): gắn cảnh vào hành động, trạng thái nhóm mới + i18n, e2e kích hoạt.
  - [ ] H2 (M3): **hoạt cảnh tại điểm hộ chiếu** (người dùng chốt 2026-12-08): dừng ở mỗi điểm đóng dấu hộ chiếu (T19) thì có một cảnh quay riêng cho địa điểm đó: camera lướt quanh công trình/cảnh đặc trưng (Cổng trời Quản Bạ, Núi đôi, Dốc Thẩm Mã, Nhà Vương, Phố cổ Đồng Văn, Mã Pí Lèng nhìn xuống sông Nho Quế, Cột cờ Lũng Cú, ...), nhân vật tạo dáng, kết bằng con dấu hộ chiếu. Mỗi điểm một định nghĩa hoạt cảnh trong `packages/content`; chỉ phát lần đầu đóng dấu, xem lại được từ hộ chiếu. Làm sau T32 G3 (cần model công trình của điểm check-in).
- [ ] **T31 Đi đôi và đổi lái (chơi nhóm).** Người dùng chốt 2026-12-08: người ngồi sau là **một người chơi thật khác trong phòng** (không có bạn đồng hành do máy điều khiển). Chơi một mình thì không có đi đôi. Mọi thứ làm **như ngoài đời thật**.
  - **Chọn từ đầu:** ở lobby/màn chuẩn bị, hai người trong phòng ghép thành một cặp "đi đôi" (một người mời, người kia đồng ý) và chọn ai lái trước. Cặp chỉ thuê/chuẩn bị **một xe**. Từ lúc xuất phát, cặp đó luôn chỉ có một xe; không có xe thứ hai cất sẵn.
  - **Người lái** điều khiển xe như bình thường; client người lái mô phỏng xe và broadcast như T15 (≤ 5 lần/giây). Client người ngồi sau gắn nhân vật vào yên sau của xe người lái, nội suy theo broadcast.
  - **Người ngồi sau** làm được vài thao tác vui: vẫy chào / biểu cảm (người trong nhóm thấy), **chỉ đường** (bấm trái/phải/thẳng → mũi tên gợi ý hiện trên màn hình người lái, nhất là gần ngã rẽ), chụp ảnh, nhìn quanh bằng camera. Không điều khiển ga, phanh, lái.
  - **Đổi lái:** chỉ khi xe đã dừng. Một người bấm "Đổi lái", người kia đồng ý; quyền mô phỏng xe (vị trí, hướng, xăng, tình trạng xe) chuyển sang người kia; hoạt cảnh ngắn hai người đổi chỗ. Khi thể lực người lái thấp, HUD gợi ý đổi lái.
  - **Xuống xe = bị bỏ lại:** khi xe dừng, ai cũng có thể bấm "Xuống xe" (hỏi xác nhận: "Bạn sẽ ở lại đây, xe đi tiếp với bạn đồng hành"). Người ở lại xe giữ xe (thành người lái nếu đang ngồi sau). Người xuống xe:
    - **Đi bộ** dọc đường (rất chậm, tốn thể lực), có hoạt cảnh/chuyển động đi bộ.
    - **Gọi người hỗ trợ đi đường** (xe ôm/người dân): chờ vài phút trong game, trả tiền theo quãng đường, được chở tới **điểm thuê xe** gần nhất.
    - Ở điểm thuê xe: **thuê xe** (giá theo `bikes.ts`) rồi đi tiếp một mình, hoặc **về** bằng xe khách (kết thúc chuyến như MVP).
    - Nếu xe của bạn đồng hành quay lại và dừng gần (≤ ~10 m), hai người có thể ghép lại ("Lên xe") khi người đi bộ chưa thuê xe khác.
  - **Điểm thuê xe** là dữ liệu POI mới trong `packages/content` (TP Hà Giang, Yên Minh, Đồng Văn, Mèo Vạc; đề xuất, chỉnh theo thực tế).
  - **Mất kết nối** không phải là "xuống xe": người lái mất kết nối quá ~10 s thì người ngồi sau thành người lái (xe dừng tại chỗ). Người mất kết nối vào lại phòng thì ngồi lại yên sau của xe cặp mình.
  - **Mô phỏng:** mỗi người có thể lực, đói, khát, tiền riêng. Người ngồi sau mất thể lực chậm hơn người lái; thể lực **người đang lái** quyết định rung tay lái, mờ tầm nhìn. Chở hai người tăng tải: tốn xăng hơn, lên dốc chậm hơn. Mỗi người tự trả tiền ăn, ngủ; người đang lái trả tiền xăng, sửa xe. Ngã xe thì cả hai cùng bị ảnh hưởng chấn thương.
  - **Save:** lưu chế độ đi đôi, id bạn đồng hành, vai trò và trạng thái (trên xe / đi bộ / chờ hỗ trợ / đã thuê xe riêng). Save cũ = đi một mình.
  - Chế độ Thật vẫn cho đi đôi. Không thêm bảng DB (dùng Realtime Broadcast/Presence + save hiện có).
  - **Người dùng chốt thêm 2026-12-13:**
    - **Tiền thuê xe chia đôi:** mỗi người trả một nửa tiền thuê xe (làm tròn: người lái trước trả phần lẻ); đồ trong balo ai mua người nấy trả.
    - **Ăn, ngủ mỗi người tự làm:** đồng hồ hai người chạy riêng như chơi nhóm hiện nay. Người lái đang ăn/ngủ/nghỉ thì xe đứng yên; người ngồi sau tự quyết ăn/ngủ của mình (mở menu điểm dừng khi xe dừng ở POI, chỉ các mục ăn/ngủ/nghỉ, không đổ xăng/sửa xe).
    - **Đón người bị bỏ lại, hai cách:** (a) **xe ôm do máy lái** chở thật dọc mạng đường tới điểm thuê xe gần nhất (theo đường), có nút tua nhanh; trả tiền theo quãng đường; (b) **bất kỳ người chơi nào trong nhóm đang đi xe một mình** (không chở ai) dừng gần người đi bộ (≤ 10 m) thì mời "Lên xe"; người đi bộ đồng ý thì hai người thành một cặp mới, người đón là người lái. "Ghép lại" với bạn đồng hành cũ là trường hợp riêng của (b).
  - **Thiết kế kỹ thuật (Claude đề xuất, người dùng duyệt 2026-12-13):**
    - Save và group-save thêm trường `tandem` tuỳ chọn, giữ `version: 1`; thiếu trường = đi một mình.
    - Mỗi người giữ phần thân (thể lực, đói, khát, tiền, chấn thương, đồng hồ). Phần xe (xăng, tình trạng xe, lỗi hỏng, odometer) do người lái giữ và gửi định kỳ cho người ngồi sau để đổi lái/mất kết nối nhận xe với số liệu mới nhất.
    - Tin nhắn Realtime mới có Zod schema: mời/đồng ý ghép, đổi lái, xuống xe, lên xe (đón), chỉ đường, biểu cảm, trạng thái xe. Không thêm bảng DB.
    - Điểm thuê xe là dữ liệu riêng `packages/content/src/rentals.ts` (schema trong `shared`), gắn với điểm dừng của tuyến (TP Hà Giang, Yên Minh, Phố cổ Đồng Văn, Mèo Vạc). Không thêm loại POI để khỏi phải tạo lại `pois/ha-giang.json` bằng script.
    - Hằng số đề xuất (Codex kiểm lại khi viết test): người ngồi sau mất thể lực 40% so với người lái; chở thêm người = +60 kg tải (qua `loadKg`); đổi lái/xuống xe/lên xe khi tốc độ < 0,5 m/s; lên xe khi cách ≤ 10 m; gợi ý đổi lái khi thể lực người lái < 30; đi bộ 4,5 km/h, tốn thể lực gấp 2 lần lái xe; xe ôm chờ 10–20 phút trong game, giá 8.000đ/km, tối thiểu 30.000đ; người lái mất kết nối > 10 s thì người ngồi sau thành người lái.
  - [ ] D1 (M2, test trước): logic thuần đi đôi trong `shared` (thể lực người ngồi sau, tải hai người, ngã ảnh hưởng cả hai, điều kiện đổi lái/xuống xe/lên xe, gợi ý đổi lái, ai trả tiền gì, chia tiền thuê xe).
    - [x] D1a (M2): test chấp nhận. Test trước.
    - [x] D1b (M2): code.
  - [ ] D2 (M2, test trước): logic thuần bị bỏ lại: đi bộ trên mạng đường, gọi xe ôm (thời gian chờ, giá theo quãng đường, lộ trình theo đường tới điểm thuê xe gần nhất), thuê xe/về xe khách; dữ liệu điểm thuê xe.
    - [x] D2a (M2): test chấp nhận (logic + schema/dữ liệu điểm thuê xe). Test trước.
    - [x] D2b (M2): code + dữ liệu điểm thuê xe.
  - [x] D3 (M2, test trước): giao thức Realtime + save: ghép cặp ở lobby, đổi lái, xuống xe, lên xe/đón, chỉ đường, biểu cảm, trạng thái xe, chuyển quyền mô phỏng, mất kết nối/vào lại.
    - [x] D3a (M2): test chấp nhận schema tin nhắn, máy trạng thái cặp, save/group-save. Test trước.
    - [x] D3b (M2): code shared.
    - [x] D3c-1 (M2): test chấp nhận tầng mạng client (kênh tín hiệu 'tandem', store đi đôi, GroupRideSync: snapshot người lái/ngồi sau, người ngồi sau chỉ gửi nhịp tim). Test trước.
    - [x] D3c-2 (M2): code cho D3c-1.
    - [x] D3c-3 (M2): test chấp nhận SimSession theo vai trò (người lái/ngồi sau/đi bộ: mô phỏng, tải, ngã, nhận quyền lái, dịch vụ điểm dừng) + save/vào lại. Test trước.
    - [x] D3c-4 (M2): code cho D3c-3.
  - [x] D4 (M3): hiển thị hai người trên một xe, camera và nút của người ngồi sau, mũi tên chỉ đường, hoạt cảnh đổi chỗ, đi bộ, xe ôm chở đi, màn thuê xe; i18n; e2e hai trình duyệt + ảnh chụp.
    - [x] D4a-1 (M2): test chấp nhận lớp nối `tandem-runtime` (tạo store đi đôi từ lobby tới lúc đi, gắn SimSession/GroupRideSync, effect, ngã của người lái, vị trí người ngồi sau theo xe người lái, chọn xe của cặp, xe ôm/thuê xe, vào lại phòng). Test trước.
    - [x] D4a-2 (M2): code `tandem-runtime` + nối vào World.
    - [x] D4b-1 (M3): lobby ghép cặp (mời/đồng ý/chọn người lái) + màn chuẩn bị (người ngồi sau không chọn xe, chia đôi tiền thuê); i18n; ảnh chụp.
    - [x] D4b-2 (M3): HUD đi đôi: nút người ngồi sau (chỉ đường, biểu cảm), mũi tên trên màn người lái, gợi ý đổi lái, Đổi lái/Xuống xe (xác nhận)/Lên xe/Đón, hỏi đồng ý, Gọi xe ôm; i18n; ảnh chụp.
    - [x] D4b-3 (M2, test trước): nút tua nhanh xe ôm: lúc chờ thì bỏ qua thời gian chờ (đồng hồ và cơ thể tiến như đứng chờ), lúc đang chở thì chạy nhanh ×4 (nhiều bước mô phỏng mỗi frame); HUD + i18n.
    - [x] D4c-1 (M3): 3D: người ngồi sau trên xe (mình và người khác), đi bộ, xe ôm chở người, camera người ngồi sau; ảnh chụp.
    - [x] D4c-2 (M3): hoạt cảnh đổi chỗ + bảng điểm thuê xe (thuê xe / về xe khách); ảnh chụp.
    - [x] D4d (M2): e2e hai trình duyệt.
  - [x] D5: checklist chơi thử hai người (gửi người dùng 2026-12-14). Còn để sau: kiểm lại điều kiện đón (tốc độ/khoảng cách) lúc người đi bộ đồng ý.
  - [x] R (sau review đối kháng): lấy lại quyền lái khi mất gói handover, người lái vào lại trước 10 s giữ xe, người ngồi sau khôi phục khi bạn offline tự lái sau 10 s, snapshot cũ không gia hạn, mang bikeId khi đổi lái, giữ booking xe ôm qua tải lại, lưu sau khi đổi trạng thái thuê xe, giảm tin chọn xe ở màn chuẩn bị.
- [ ] **T32 Công trình ở điểm dừng.** Thay biển POI đơn lẻ bằng công trình 3D chibi theo loại: cây xăng (mái che, cột bơm), quán ăn (quán tạm, bàn ghế nhựa), homestay (nhà trình tường), tiệm sửa xe; các điểm check-in có model riêng như Cột cờ (Cổng trời Quản Bạ, Núi đôi, Dinh thự họ Vương, ...). Giữ biển nhỏ cạnh công trình để đọc tên.
  - Loại POI → model định nghĩa bằng dữ liệu trong `packages/content`. Công trình không đè lên đường; nền được san phẳng như Cột cờ.
  - Procedural hoặc GLB CC0 (≤ 2MB, ghi `CREDITS.md`); dùng instancing khi lặp lại; giữ 60fps.
  - Người dùng chốt 2026-12-21: dựng bằng code (procedural, không thêm GLB) như các model địa danh hiện có; công trình là vật cản (xe đâm được, như nhà); mỗi điểm dừng một công trình, các điểm sát nhau được đẩy dọc theo đường để không chồng lên nhau. Đặt ở đúng phía thật của điểm; phía đó có tường chắn vực thì sang phía kia; không còn chỗ hợp lệ thì chỉ giữ biển. Điểm thị trấn/hộ chiếu (stop) để G3.
  - [x] G1 (M3): mẫu phong cách + cây xăng và quán ăn; ảnh chụp e2e.
    - [x] G1a (M2, test trước): schema + dữ liệu loại điểm → công trình (content), hàm thuần đặt công trình (shared): cách đường, không chồng nhau, biển cạnh công trình, vật cản, vùng không mọc cây; đo trên dữ liệu thật.
    - [x] G1b (M3): dựng mẫu phong cách, cây xăng, quán ăn (instancing, dùng lại đạo cụ hoạt cảnh T30), vật cản và vùng không mọc cây nối vào World; ảnh chụp e2e; so e2e toàn bộ với main.
  - [x] G2 (M2): homestay, tiệm sửa xe theo mẫu G1.
  - [x] G3 (M3): công trình cho các điểm check-in. 11 điểm hộ chiếu; đã có model: Cổng trời Quản Bạ, Dinh thự họ Vương, Mã Pí Lèng, Cột cờ Lũng Cú (+ Núi đôi không phải điểm dấu). Thêm 7 điểm, định nghĩa trong danh sách riêng `stopLandmarks` (content), dùng chung LandmarkLayer; model là hàm dựng độc lập để T30 H2 dùng lại.
    - [x] G3a (M3): TP Hà Giang (cột mốc Km 0 + sân nhỏ), Phố cổ Đồng Văn (dãy nhà cổ hai tầng mái ngói âm dương, đèn lồng), Mèo Vạc (lán chợ phiên + nhà đá), Du Già (cụm nhà đất mái cọ + ruộng bậc thang nhỏ); ảnh chụp e2e.
    - [x] G3b (M3): Dốc Bắc Sum, Dốc Thẩm Mã (đài ngắm cảnh gỗ, lan can, ụ đá, gùi hoa), Yên Minh (rừng thông + lán nghỉ); ảnh chụp e2e.
  - [ ] G4: sửa theo review đối kháng (2026-12-22).
    - [ ] G4a (M2): 7 công trình điểm hộ chiếu là vật cản đặc (hộp theo bao model); công trình POI có móng lộ > 3 m thì không dựng (giữ biển) và bỏ vật cản (đo thật: 18/264 cái > 3 m, max 7,4 m).
    - [x] G4b (M3): Yên Minh bệ lộ ≤ 3 m, cách mép đường ≥ 12 m; test nền áp cho cả 3 điểm G3b.
- [ ] **T33 Làm đẹp thế giới 3D và giao diện.** Người dùng chốt 2026-12-21: giao diện hiện còn thô; làm đẹp cả thế giới 3D lẫn giao diện (HUD, menu, các màn), **ưu tiên thế giới 3D**; tham khảo cảm giác thế giới mở của GTA (ánh sáng, không khí, độ dày chi tiết), không sao chép tài sản hay nhận diện của game đó. Làm sau T32. Kế hoạch chi tiết, chia task và câu hỏi (giữ phong cách chibi tới đâu, hiệu ứng hậu kỳ có cần thư viện mới không) sẽ lập khi bắt đầu; vẫn giữ mục tiêu 60fps laptop tầm trung, 30fps điện thoại.
