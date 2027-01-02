# SPEC: Phượt Chibi (tạm)

> Tài liệu thiết kế và danh sách việc **đang mở**. Claude đọc file này để lập kế hoạch và giao task cho Codex.
> Trạng thái: `[ ]` chưa làm · `[~]` đang làm · `[x]` xong. Claude cập nhật sau mỗi task; task xong hẳn thì chuyển sang file lưu trữ.
>
> - Thiết kế MVP gốc, task đã xong (T01–T32) và luật chi tiết: [docs/spec-archive.md](docs/spec-archive.md), chỉ mở khi sửa lại tính năng đó.
> - Ý tưởng chưa duyệt: [docs/ideas.md](docs/ideas.md).

## 1. Theo dõi nhanh

| Task | Nội dung | Trạng thái |
|---|---|---|
| **T34** | Nhiệm vụ giúp người dân (mục 7) | Đang làm: N1–N6 xong (luật, 12 nhiệm vụ, giao diện, kỷ vật trên nhân vật và tủ kỷ vật), N7 đã review và sửa, còn chờ người dùng chơi thử (`docs/playtest-t34.md`) |
| **T35** | Âm thanh thế giới và còi xe (mục 8.1) | S1–S3 xong, đã review và sửa; còn chờ người dùng chơi thử (`docs/playtest-t35.md`) |
| **T36** | Đường có sự sống: người, vật nuôi, xe ngược chiều (mục 8.2) | L1 đến L4 xong trên nhánh `feat/t36-living-road`; chờ người dùng chơi thử rồi merge |
| **T37** | Khoảnh khắc hiếm: biển mây, cầu vồng... (mục 8.3) | Duyệt ý tưởng 2026-12-22 |
| **T38** | 10 mini game MG1–MG10 (mục 9) | Cả ba đợt A, B, C đã merge (PR #52–#54); còn chờ người dùng chơi thử |
| **T39** | **Giao diện mới và lý do quay lại**, 14 giai đoạn (mục 11) | Người dùng chốt 2026-12-25; bắt đầu từ GĐ 0 sau khi T36 merge |
| **T33** | Làm đẹp thế giới 3D (mục 10) | Phần giao diện chuyển sang T39; phần 3D dời lại, chưa lập kế hoạch chi tiết |
| **T30 H2** | Hoạt cảnh tại điểm hộ chiếu (mục 10) | Làm được rồi (T32 đã xong) |
| **T25** | Nhạc nhóm (mục 10) | Dở dang trên nhánh `feat/group-music` |

**Thứ tự Claude đề xuất 2026-12-25 (chờ người dùng chốt):** người dùng chơi thử T34, T35, T36, T38 → merge T36 → **T39** theo thứ tự giai đoạn ở mục 11.2. T30 H2 làm ngay sau T39 GĐ 8 (dùng chung máy quay và con dấu); T33 phần 3D rồi T37 làm sau T39; T25 làm sau GĐ 5.5 vì cùng sửa bảng nhạc.

**Đã có trong game:** cung Hà Giang → Mèo Vạc, nhánh Lũng Cú, vòng Du Già · mô phỏng xăng/thể lực/đói/khát/hỏng xe, 3 độ khó · ngã xe, vực, cứu hộ · 6 mùa, 16 sự kiện · 11 điểm hộ chiếu, tài khoản · nhân vật tuỳ biến, hoạt cảnh, công trình ở điểm dừng · chụp ảnh, album · chơi nhóm ≤ 10 người, chat, ảnh nhóm, đi đôi · tự lái, radio và YouTube · tiếng Việt/Anh.

## 2. Tầm nhìn

Game giải trí trên trình duyệt: đi phượt các cung đường thật ở Việt Nam với nhân vật 3D chibi. Đường bám theo hình dạng và độ cao thật, nên người từng đi Hà Giang sẽ nhận ra các khúc cua của Mã Pí Lèng. Đi một mình hoặc rủ tối đa 10 người bạn.

**Cảm xúc muốn tạo ra:** "chuyến đi thật nhưng dễ thương". Có lo xăng, có mỏi, có mưa, nhưng cuối cùng được một album ảnh đẹp và những người đã gặp dọc đường.

**Ngoài phạm vi hiện tại:** ô tô, máy bay, cung đường khác, voice chat, kiếm tiền, app điện thoại.

```
Chuẩn bị (độ khó, mùa, nhân vật, xe, balo)
   → Lái xe (xăng / thể lực / thời tiết)
   → Dừng ở điểm (ngắm cảnh, chụp ảnh, ăn, đổ xăng, nghỉ, NHẬN VÀ TRẢ NHIỆM VỤ)
   → Sự kiện dọc đường
   → Về đích: tổng kết, album, KỶ VẬT mang về
```

## 3. Cung đường Hà Giang

Km tính từ TP Hà Giang theo dữ liệu trong `packages/content/networks/ha-giang.json`.

| Điểm dừng (id) | Vị trí | Ghi chú |
|---|---|---|
| `tp-ha-giang` | km 0 | Xuất phát, thuê xe |
| `doc-bac-sum` | km 28 | Dốc dài |
| `cong-troi-quan-ba` | km 45 | Cổng trời, Núi đôi Cô Tiên |
| `yen-minh` | km 97 | Rừng thông, thuê xe |
| `doc-tham-ma` | km 109 | Khúc cua đẹp |
| `dinh-thu-ho-vuong` | km 129 | Sà Phìn |
| `cot-co-lung-cu` | cuối nhánh Lũng Cú | Vào từ hai ngã rẽ (Sà Phìn hoặc Ma Lé), đường cụt |
| `pho-co-dong-van` | km 143 | Nghỉ đêm, thuê xe |
| `ma-pi-leng` | km 154 | Cao trào, sông Nho Quế |
| `meo-vac` | km 166 | Đích (xe khách) hoặc đi tiếp vòng Du Già |
| `du-gia` | km 70 của vòng (dài 137 km) | Vòng kết thúc ở TP Hà Giang |

- Toạ độ và hình dạng đường lấy từ OSM bằng script, không nhập tay. Tỷ lệ hình học 1:1; nén bằng `SPEED_SCALE` (×3) và `TIME_SCALE`.
- Hai quãng dài không có điểm dừng lớn: **Quản Bạ → Yên Minh (53 km)** và **Mèo Vạc → Du Già (70 km)**. Nội dung mới nên ưu tiên lấp hai quãng này.

## 4. Quy tắc game (logic thuần trong `packages/shared`)

| Hệ thống | Quy tắc chính |
|---|---|
| Xăng | Hao theo tốc độ, độ dốc, tải trọng. Hết xăng thì dắt xe hoặc gọi cứu trợ (mất tiền) |
| Thể lực | Giảm theo thời gian lái, đường xấu, mưa, rét, đói. Thấp thì rung tay lái, mờ tầm nhìn. Hồi khi nghỉ, ăn, ngủ |
| Đói / khát | Giảm theo thời gian. Đặc sản hồi nhiều hơn |
| Tình trạng xe | Lốp, phanh, xích, nhớt. Sửa bằng đồ mang theo hoặc ở tiệm |
| Lái và ngã | Lái tự do trên mạng đường, ra ngoài đường ≤ 50 m. Xe đã dừng trên đường hoặc lề thì tự giữ phanh, có ga mới đi. Ngã 3 mức theo tốc độ, có chấn thương. Vực có cảnh báo và cứu hộ |
| Thời tiết, mùa | Mưa làm trơn, sương giảm tầm nhìn; 6 mùa đổi cảnh, giá, sự kiện |
| Tiền | Ngân sách đầu chuyến. Hiện **chỉ có chi, chưa có cách kiếm** (T34 bổ sung) |
| Balo | 40 lít, 15 kg. Đồ mang theo quyết định cách xử lý sự kiện |

**Độ khó:** *Thư giãn* (không hết xăng, không hỏng xe) · *Phượt thủ* (mặc định) · *Thật* (hao và hỏng cao, không "đi nhanh", không tự lái). Hệ số đặt trong `packages/content/src/difficulty.ts`.

Luật chi tiết (góc dốc, mức ngã, đi đôi, giá, mùa...) xem file lưu trữ.

## 5. Chụp ảnh và chơi nhóm

- **Chụp ảnh:** dừng game, camera bay trong bán kính giới hạn; chọn dáng, khung, filter; tải PNG và lưu album. Chụp nhóm có đếm ngược 3 giây.
- **Nhóm ≤ 10 người:** phòng mã 6 ký tự, đăng nhập ẩn danh, đồng bộ qua Supabase Realtime (≤ 5 tin/giây), không server riêng. Mỗi client tự mô phỏng xe mình. Cảnh báo tụt lại > 2 km.

## 6. Hình ảnh, âm thanh, kỹ thuật

- 3D chibi low-poly, màu pastel ấm. Model dựng bằng code hoặc CC0/CC-BY; ghi nguồn trong `CREDITS.md`.
- Thế giới chia chunk khoảng 500 m, chỉ giữ quanh người chơi; cảnh vật instancing với seed cố định.
- **Còn thiếu so với thiết kế ban đầu:** tiếng xe máy, gió, mưa. Game hiện chỉ có radio/YouTube. T35 sẽ bổ sung.
- Mục tiêu: 60fps laptop tầm trung, 30fps điện thoại; hạ tầng 0 đồng.

## 7. T34: Nhiệm vụ giúp người dân

**Người dùng chốt 2026-12-22:** điều cuốn hút chính là **câu chuyện và giúp người dân**; thưởng **cả tiền trong chuyến lẫn đồ giữ mãi**; làm **song song T33**.

Mục 7.1–7.5 là **đề xuất của Claude**, sửa được trước khi bắt đầu code.

### 7.1 Cách chơi

1. Tới điểm dừng hoặc quán, homestay có dấu **"!"**, mở menu, nghe người dân nhờ việc (2–3 câu thoại), chọn *Nhận* hoặc *Để sau*.
2. **Sổ nhiệm vụ** ghi việc cần làm và nơi đến; bản đồ và mini-map có dấu nơi đến.
3. Làm xong thì gặp người nhận: lời cảm ơn, tiền, có thể kèm kỷ vật.

- Giữ tối đa **3 nhiệm vụ** cùng lúc. Bỏ bất cứ lúc nào, không bị phạt.
- Không đếm ngược. Điều kiện giờ (ví dụ hoàng hôn) là để chờ đúng lúc; lỡ thì hôm sau làm lại.
- Nơi đến nằm **phía trước theo chiều đi thường** hoặc trên nhánh, không bắt quay lại quãng đường dài.
- Chơi nhóm: mỗi người làm nhiệm vụ riêng. Nhiệm vụ chung cả đoàn để sau.
- Nhân vật nhờ việc là hư cấu; viết tôn trọng văn hoá người Mông, Tày, Dao, Lô Lô, không đùa cợt giọng nói hay trang phục.

### 7.2 Bốn loại bước (ghép lại thành nhiệm vụ)

| Loại | Xong khi | Dùng hệ thống có sẵn |
|---|---|---|
| `deliver` | Mang món hàng tới đúng nơi. Một nhiệm vụ có thể có nhiều món, nhiều nơi giao; hết chỗ thì không nhận được (luật chở ở 7.6) | Balo, tải trọng, xăng |
| `photo` | Chụp ở đúng nơi, đúng dáng/giờ/mùa. Kiểm tra dữ liệu lúc chụp, **không** nhận dạng hình | Chế độ chụp ảnh |
| `visit` | Tới nơi và nói chuyện | Điểm dừng |
| `do` | Làm một việc: ăn món, đi thuyền, nghỉ, ngủ | Menu điểm dừng |

### 7.3 Phần thưởng

- **Tiền trong chuyến:** 50–200 nghìn mỗi nhiệm vụ, số tròn nghìn. Đủ thấy vui nhưng không xoá nỗi lo tiền (ngân sách đầu chuyến 1,5–3 triệu).
- **Kỷ vật giữ mãi:** khăn thổ cẩm, vòng bạc, sticker dán xe, móc khoá treo balo... Đeo hoặc gắn được, bạn cùng nhóm thấy. Mỗi kỷ vật nhận một lần; làm lại nhiệm vụ ở chuyến sau chỉ nhận tiền.
- Lựa chọn nhân vật đang miễn phí **không bị khoá lại**.

### 7.4 Mười hai nhiệm vụ đợt đầu (người dùng duyệt 2026-12-22)

| # | Nhiệm vụ | Nhận → xong | Loại | Kỷ vật |
|---|---|---|---|---|
| 1 | **Thư gửi lên cao nguyên.** Bưu tá nhờ mang thư. Nhiệm vụ làm quen | TP Hà Giang → Quản Bạ | deliver | Sticker "Km 0" |
| 2 | **Mẻ mật ong đầu mùa** | Dốc Bắc Sum → quán gần Bạch Đích → Yên Minh | deliver | |
| 3 | **Núi đôi cho bà.** Bà cụ mắt kém muốn cháu có tấm ảnh Cổng trời | Quản Bạ | photo | Móc khoá quả còn |
| 4 | **Cuốn vở cho lớp học.** Chở sách vở, hàng khá nặng | Yên Minh → Lũng Cú | deliver | Vòng tay chỉ màu |
| 5 | **Chín khúc cua.** Hoạ sĩ trẻ cần ảnh Dốc Thẩm Mã buổi sớm | Yên Minh → Dốc Thẩm Mã, 5–8 giờ | photo | |
| 6 | **Sợi lanh dệt dở.** Mang lanh cho người dệt | Dinh Vương → Đồng Văn | deliver | Khăn thổ cẩm |
| 7 | **Bát cháo đêm phố cổ.** Ăn cháo ấu tẩu, nghe chủ quán kể chuyện | Đồng Văn, buổi tối | do | |
| 8 | **Lá cờ trên đỉnh.** Dang tay chụp dưới Cột cờ | Lũng Cú | photo | Sticker Cột cờ |
| 9 | **Lời nhắn bên sông.** Nhắn người lái thuyền rồi đi thuyền Nho Quế | Đồng Văn → Mã Pí Lèng | visit + do | |
| 10 | **Hoàng hôn Mã Pí Lèng** | Mã Pí Lèng, 17–18 giờ | photo | Khung ảnh riêng |
| 11 | **Người trong tấm ảnh cũ.** Chuỗi 4 bước: hỏi thăm qua các bản để trả tấm ảnh | Yên Minh → Đồng Văn → Mèo Vạc → quán dọc đường → Du Già | visit × 4 | Khung "Ảnh cũ" + nón lá |
| 12 | **Hạt giống tam giác mạch.** Chỉ mùa `tam-giac-mach` | Mèo Vạc → quán dọc đường → Du Già | deliver | Hoa cài mũ |

Nhiệm vụ 2, 11, 12 có điểm ghé ở quán không tên trên hai quãng dài (mục 3). Nhiệm vụ 4 không nhận được khi đi xe hai người (sách vở chiếm 2 chỗ). Dữ liệu: `packages/content/src/quests.ts`; lời thoại: `apps/web/src/i18n/quests.{vi,en}.ts`.

### 7.5 Chia việc

Logic làm test trước; người viết code không sửa test. T34 không sửa `world/`, T33 (phần 3D) không sửa `hud/`, để hai việc chạy song song không đụng nhau.

- [x] **N1 (M2):** test chấp nhận cho luật nhiệm vụ trong `shared/src/quest`: schema, nhận, từng loại bước, chuỗi, bỏ, balo đầy, thưởng đúng một lần, tối đa 3 việc.
- [x] **N2 (M2):** code cho N1, không sửa test.
- [x] **N3 (M1/M2):** 12 nhiệm vụ và kỷ vật trong `packages/content`, lời thoại Việt/Anh. Test: địa điểm có thật, tới được trên mạng đường, giờ/mùa có thể xảy ra.
- [x] **N4:** lưu và nối vào game.
  - [x] N4a (M2, test trước): tiến độ lưu trong save (trường tuỳ chọn, save cũ vẫn đọc được); kỷ vật lưu riêng trên máy, không mất khi đi chuyến mới.
  - [x] N4b (M2, test trước): nối vào phiên chơi: cân nặng hàng, tiền thưởng, điều kiện ảnh, hành động ở điểm dừng.
- [x] **N5 (M2):** giao diện đơn giản: mục nhiệm vụ trong menu điểm dừng, sổ nhiệm vụ, dấu trên bản đồ, thông báo xong việc; i18n; e2e chơi trọn một nhiệm vụ.
- [x] **N6 (M3):** kỷ vật trên nhân vật, xe, balo; tủ kỷ vật; bạn trong nhóm thấy; ảnh chụp e2e. Luật đeo (Claude đề xuất): mỗi vị trí 1 món, sticker xe tối đa 3, tự đeo khi nhận nếu còn chỗ; khung ảnh mở khoá trong chế độ chụp.
- [ ] **N7:** review đối kháng, checklist chơi thử.
  - [x] Review hai lượt, đã sửa: kỷ vật ghi lỗi thì thử ghi lại sau; balo và hàng của người ngồi sau tính vào xăng; bỏ gói tải của lần ghép đôi cũ.
  - [ ] Người dùng chơi thử theo `docs/playtest-t34.md`.
  - Rủi ro chấp nhận: kho kỷ vật lỗi suốt tới hết chuyến rồi tải lại trang thì kỷ vật chưa ghi bị mất.

**Đợt đầu xong khi:** nhận và trả được cả 12 nhiệm vụ; tải lại trang không mất tiến độ; kỷ vật còn nguyên ở chuyến sau; save cũ vẫn mở được.

Không cần thư viện hay bảng dữ liệu mới. Đồng bộ kỷ vật theo tài khoản cần migration, phải hỏi trước.

### 7.6 Luật giao hàng

**Người dùng chốt 2026-12-22:**
- Đang chở hàng nhiệm vụ thì **không "đi nhanh"** được. Bỏ nhiệm vụ thì đi nhanh lại được.
- **Ngã nặng khi chở hàng:** giảm nửa tiền thưởng, vẫn được kỷ vật.

- **Được chở nhiều hàng**, miễn là hợp sức chở: đi một mình chở được nhiều, xe hai người chở ít hơn, có phân loại hàng cồng kềnh.
- Hàng lên xe ngay khi nhận. Mùa chỉ xét lúc nhận. Việc đã xong không nhận lại trong cùng chuyến. Bỏ rồi nhận lại thì hàng như mới.

**Con số cụ thể (Claude đề xuất):**
- Hàng **nhỏ** nằm trong balo, theo giới hạn 40 lít, 15 kg.
- Hàng **cồng kềnh** chằng lên xe, mỗi món chiếm 1–3 chỗ. Một mình: 3 chỗ, 40 kg. Xe hai người: mỗi người 1 chỗ, 15 kg.
- Đang chở nhiều rồi mới ghép đôi thì không mất hàng, chỉ không nhận thêm hàng cồng kềnh tới khi đủ chỗ.
- Giảm nửa tiền thì làm tròn lên nghìn đồng.

**Người dùng chốt 2026-12-22:** về đích khi còn nhiệm vụ dở thì nhiệm vụ kết thúc theo chuyến, chuyến sau nhận lại được.

## 8. Thế giới sống động (T35, T36, T37)

**Người dùng chốt 2026-12-22:** làm cả âm thanh thế giới, còi chào, đường có sự sống và khoảnh khắc hiếm. Chi tiết dưới đây là **đề xuất của Claude**.

### 8.1 T35: Âm thanh thế giới và còi xe

| Nhóm | Âm thanh |
|---|---|
| Xe | Tiếng máy theo ga và tốc độ, phanh, đi trên sỏi, ngã xe |
| Thời tiết | Mưa, gió (to hơn khi đổ đèo và ở Mã Pí Lèng) |
| Nơi chốn | Ve ở rừng thông, nước chảy gần sông, gà gáy sáng sớm, dế ban đêm, tiếng khèn gần bản |
| Hành động | Đổ xăng, đóng dấu hộ chiếu, xong nhiệm vụ, chụp ảnh |

- **Còi: phím `H`** (đang trống) và một nút trên màn hình. Bạn cùng nhóm ở gần cũng nghe thấy; giới hạn số lần bấm để khỏi làm phiền.
- Cài đặt có hai thanh âm lượng: *Xe và thiên nhiên*, *Hiệu ứng*. Radio/YouTube giữ âm lượng riêng.
- Tiếng máy và gió tạo bằng Web Audio; tiếng còn lại dùng file CC0, ghi `CREDITS.md`. Không cần thư viện mới.
- Trình duyệt chỉ cho phát tiếng sau khi người chơi bấm lần đầu, nên bật tiếng từ nút xuất phát.

- [x] **S1 (M2, test trước):** luật âm thanh thuần: tốc độ, ga, thời tiết, giờ, địa điểm → loại tiếng và âm lượng.
- [x] **S2 (M2):** bộ phát, tiếng máy, gió, mưa; thanh âm lượng; tắt tiếng khi ẩn tab.
- [x] **S3 (M2):** tiếng nơi chốn, tiếng hành động, còi, gửi còi cho nhóm; e2e.

### 8.2 T36: Đường có sự sống

- **Người:** đi bộ đeo gùi, trẻ em ven đường, người làm nương, người ngồi trước quán. **Bấm còi hoặc vẫy tay thì họ vẫy lại**; mỗi lần đầu gặp có thể có một câu chào.
- **Vật nuôi:** trâu, dê, gà, chó, lợn đen. Có lúc đàn dê băng qua đường, phải chờ hoặc bấm còi.
- **Xe:** xe máy và xe tải đi ngược chiều, thỉnh thoảng xe khách. Thưa, chạy chậm, nháy đèn ở khúc cua khuất.
- Đông hơn ở thị trấn, buổi sáng, ngày chợ; vắng về đêm và khi mưa.
- Dựng bằng code theo phong cách nhân vật hiện có, instancing, chỉ hiện quanh người chơi; máy yếu thì giảm số lượng.
- Chơi nhóm: người và vật nuôi đứng yên giống nhau nhờ seed. Xe và vật đang chạy do từng máy tự tính nên có thể khác nhau; không gửi qua mạng để giữ hạn mức miễn phí.
- Tự lái (`L`) phải biết giảm tốc và chờ.

- [x] **L1 (Claude `opus`, test trước):** luật xuất hiện và di chuyển: mật độ theo nơi/giờ/mùa, đi đúng làn, không chồng lên nhau hay công trình. Code ở `packages/shared/src/life`, số liệu ở `packages/content/src/life.ts`. Khi nối vào game (L2), truyền công trình thật của game vào `haGiangLifeInput(seed, sites)`, vì vị trí mặc định chỉ gần đúng.
  - Số do Claude đề xuất, chưa chốt: đường vắng 7 giờ sáng khoảng 7 nhóm/km, thị trấn khoảng 42; xe ngược chiều 7–10 m/s (không nhân 3 như xe người chơi); chợ phiên 6–7 ngày một lần, so le giữa các thị trấn; đàn vật nuôi tự qua đường dưới 25 giây, bấm còi thì nhanh hơn.
- [x] **L2 (Claude `opus`):** model và hoạt ảnh người, vật nuôi; vẫy lại khi có còi hoặc phím vẫy (`V`); câu chào nổi trên đầu; ảnh chụp e2e, đo fps. Xem thử đàn dê bằng `?herd=1`.
  - Số do Claude đề xuất, chưa chốt: người trong khoảng 70 m phía trước và 15 m phía sau vẫy 2,8 giây; khoảng nửa số người có câu chào, mỗi người một lần; máy yếu hiện 60% hoặc 35% số người, đàn vật qua đường không bị giảm.
- [x] **L3 (Claude `opus`, test trước cho phần rẽ ngã ba):** xe máy, xe tải, xe khách ngược chiều; rẽ mượt qua ngã ba, dừng chờ đàn vật nuôi, bật đèn khi tối, nháy đèn vàng ở cua khuất. Xem thử bằng `?traffic=truck` (hoặc `motorbike`, `coach`). L4 lấy xe đang chạy từ `TrafficLayer.vehicles`.
- [x] **L4 (Claude `opus`, test trước):** đâm xe thì ngã theo 3 mức có sẵn; người và vật luôn tự né, không ai bị thương; tự lái (`L`) chờ đàn vật, nhường xe ở ngã ba và bám sau xe chậm, có dòng báo đang chờ gì. Xe ngược chiều nép lề tối đa 0,7 m khi người chơi đi gần giữa đường (nếu không, chỉ giữ `W` là đâm xe đầu tiên). Xem thử va chạm bằng `?ram=truck`.

**Luật va chạm (người dùng chốt 2026-12-22):** người và vật nuôi **luôn kịp tránh**, không ai bị thương; đâm xe ngược chiều thì ngã theo 3 mức đang có.

### 8.3 T37: Khoảnh khắc hiếm

| Khoảnh khắc | Điều kiện |
|---|---|
| **Biển mây** | 5–7 giờ sáng, đêm trước mưa hoặc có sương, ở nơi cao (Cổng trời, Mã Pí Lèng, Lũng Cú) |
| **Cầu vồng** | Vừa tạnh mưa, ban ngày, mặt trời thấp |
| **Dải Ngân Hà** | Đêm quang, xa thị trấn (trời hiện đã có sao thường) |
| **Tia nắng xuyên mây** | Chiều muộn, sau mưa hoặc nhiều mây |
| **Hoàng hôn đỏ rực** | Một số chiều quang |
| **Đom đóm** | Đêm mùa hè gần ruộng, sông |
| **Mưa cánh hoa** | Mùa `hoa-dao`, có gió |

- Hiếm nhưng không may rủi hoàn toàn: người dân hoặc chủ homestay **mách trước** ("mai chắc có mây đấy, dậy sớm nhé"). Ngủ homestay sẽ có thêm lựa chọn dậy sớm.
- Lần đầu gặp thì nhạc hiệu nhẹ, gợi ý bấm `P`. Ảnh chụp lúc đó có nhãn riêng và dùng được cho nhiệm vụ chụp ảnh.
- Chỉ là cảnh đẹp, không đổi độ bám đường hay chỉ số.
- Chơi nhóm: đồng hồ mỗi người chạy riêng nên có thể không cùng thấy. Khi một người gặp, cả nhóm nhận thông báo.

- [ ] **K1 (M2, test trước):** luật điều kiện và lời mách trước; nhãn ảnh; dậy sớm.
- [ ] **K2 (M3):** biển mây, cầu vồng, Ngân Hà; ảnh chụp e2e, đo fps.
- [ ] **K3 (M3):** các khoảnh khắc còn lại.

## 9. T38: Mini game

**Người dùng chốt 2026-12-22:** làm **MG1 đến MG10**. Luật chung và chi tiết từng trò là đề xuất của Claude, sửa được trước khi code.

### 9.1 Luật chung

- Mỗi trò **20–60 giây**, chỉ dùng 1–4 phím hoặc chạm màn hình, hiểu ngay trong một câu hướng dẫn.
- **Luôn bỏ qua được**, bỏ qua thì nhận kết quả bình thường như hiện nay. Chơi tốt được thưởng thêm; chơi dở **không bao giờ bị thiệt**.
- Thưởng mỗi nơi một lần mỗi ngày trong game, để không thành chỗ cày tiền. Chơi lại cho vui thì thoải mái.
- Ba mức kết quả bằng lời ("Khéo quá!", "Được đấy", "Lần sau nhé"), không có chữ "Thua".
- Có chế độ dễ: chậm hơn, không cần phản xạ nhanh, không chỉ dựa vào màu hay âm thanh.
- Các trò dùng chung một khung (bắt đầu, hướng dẫn, kết quả, thưởng); thêm trò mới không phải làm lại từ đầu.

### 9.2 Danh sách trò

| Mã | Trò | Cách chơi | Ở đâu | Chơi tốt được | Công |
|---|---|---|---|---|---|
| MG1 | **Nướng ngô** | Trở bắp đúng lúc, để vàng đều, đừng cháy | Gánh ngô ven đường | No hơn, thêm thể lực | S |
| MG2 | **Vá săm** | Nhúng săm vào chậu, tìm chỗ sủi bọt, dán và bơm vừa hơi | Khi thủng săm | Sửa nhanh hơn | M |
| MG3 | **Chằng hàng lên xe** | Xoay và xếp thùng, bao, gùi cho vừa và cân | Khi nhận nhiệm vụ giao hàng | Thêm tiền công | M |
| MG4 | **Thổi khèn** | Bấm theo nốt nhạc rơi, 4 phím | Homestay, Đồng Văn | Thể lực, kỷ vật khèn nhỏ | M |
| MG5 | **Giã bánh dày** | Giã theo nhịp; đi nhóm thì hai người thay phiên | Mèo Vạc, bản | Bánh mang theo ăn dọc đường | S |
| MG6 | **Lùa dê** | Dùng còi và vị trí xe đưa đàn dê qua đường | Dọc đường, sự kiện đàn dê qua đường | Nước uống, lần đầu được chuông dê | M |
| MG7 | **Ném còn** | Canh góc và lực, ném quả còn qua vòng tròn | Du Già, mùa `hoa-dao` | Kỷ vật quả còn | S |
| MG8 | **Dệt thổ cẩm** | Nhớ và lặp lại hoa văn, dài dần | Quản Bạ | Màu khăn mới | S |
| MG9 | **Chèo thuyền Nho Quế** | Lái thuyền nhẹ nhàng qua hẻm vực, tránh đá, ngắm cảnh | Mã Pí Lèng, khi đi thuyền | Ảnh đặc biệt | L |
| MG10 | **Đánh yến** | Đỡ quả cầu lông gà càng lâu càng tốt; chơi đôi được | Bản, mùa `hoa-dao` | Danh hiệu vui | S |

### 9.3 Chia việc

Làm theo thứ tự này để trò nào cũng có sẵn thứ nó cần. Mỗi trò một task, luật chơi có test trước.

- [x] **P1 (M2, test trước):** khung chung: trạng thái, chấm điểm, thưởng một lần mỗi ngày, bỏ qua, lưu.
- [x] **P2 (Claude `standard`):** giao diện mẫu cùng **MG1 Nướng ngô**; bàn phím và cảm ứng; Playwright và ảnh chụp. Đã review và sửa lỗi địa điểm tính thưởng khi đi đôi.
- [x] **P3:** người dùng yêu cầu tiếp tục với khung MG1 hiện tại. [Checklist MG1](docs/playtest-t38-mg1.md) vẫn dùng được để góp ý.
- [x] **Đợt A, gắn với việc có sẵn:**
  - [x] MG2 Vá săm (Claude `standard`): kiểm tra bàn phím, cảm ứng, thời gian sửa và bộ vá. [Checklist MG2](docs/playtest-t38-mg2.md)
  - [x] MG8 Dệt thổ cẩm (Claude `standard`): mở ở Quản Bạ, khăn chàm lưu qua chuyến; Playwright bàn phím/cảm ứng và tủ kỷ vật. [Checklist MG8](docs/playtest-t38-mg8.md)
  - [x] MG7 Ném còn (Claude `standard`): mở ở Du Già mùa `hoa-dao`, trúng cả 3 lần được quả còn Du Già; Playwright bàn phím/cảm ứng. [Checklist MG7](docs/playtest-t38-mg7.md)
  - [x] MG3 Chằng hàng lên xe (Claude: test `opus`, code `standard`): mở từ lời nhờ giao hàng, xếp cân thêm 10.000đ khi giao xong, mỗi nơi một lần mỗi ngày. [Checklist MG3](docs/playtest-t38-mg3.md)
- [x] **Đợt B, trò nhịp điệu và chơi đôi** (Claude: test và review `opus`, code `standard`/`opus`):
  - [x] MG4 Thổi khèn: phố cổ Đồng Văn và các homestay, +10 thể lực mỗi nơi mỗi ngày, lần đầu được khèn nhỏ. [Checklist MG4](docs/playtest-t38-mg4.md)
  - [x] MG5 Giã bánh dày: Mèo Vạc, Du Già; bánh cất vào mục Lương khô, balo đầy thì ăn luôn. [Checklist MG5](docs/playtest-t38-mg5.md)
  - [x] MG10 Đánh yến: Sà Phìn, Lũng Cú mùa `hoa-dao`; đỡ liền 10 quả được danh hiệu ở tổng kết chuyến. [Checklist MG10](docs/playtest-t38-mg10.md)
  - [x] Chơi đôi cho MG5 và MG10 qua phòng nhóm: mỗi người một nốt chẵn/lẻ, thưởng riêng; bạn rời thì người ở lại chơi tiếp. Mới thử hai tab cục bộ, chưa thử Supabase thật. [Checklist chơi đôi](docs/playtest-t38-duo.md)
- [x] **Đợt C, có cảnh 3D riêng trong hộp thoại** (Claude: test và review `opus`):
  - [x] MG6 Lùa dê: mở từ sự kiện mới `dan-de-qua-duong`, đưa 7/8 con qua được 15 nước, lần đầu được chuông dê. Làm tách khỏi T36 (người dùng chốt 2026-12-25, cùng các mức thưởng và ngưỡng thắng của MG6, MG9); khi T36 có đàn dê trên đường thì cho đàn dê đó mở trò này. [Checklist MG6](docs/playtest-t38-mg6.md)
  - [x] MG9 Chèo thuyền Nho Quế: Mã Pí Lèng, giá và thời gian bằng chuyến thuyền thường; qua êm 10/12 cụm đá được ảnh bưu thiếp trong album. [Checklist MG9](docs/playtest-t38-mg9.md)
- [ ] **P4:** sau mỗi đợt: review đối kháng, chơi thử; trò nào chưa vui thì chỉnh trước khi sang đợt sau. Đợt A: đã review và sửa (đề mới mỗi ván, đồng hồ dừng khi ẩn tab), mutation 94,8%; còn chờ người dùng chơi thử. Đợt B: review đối kháng tìm 7 lỗi chơi đôi, đã sửa; mutation 94,8%; còn chờ người dùng chơi thử. Đợt C: review đối kháng nêu 8 điểm, đã sửa; mutation 97,5%; còn chờ người dùng chơi thử.

## 10. Việc đang mở khác

- [ ] **T33 Làm đẹp thế giới 3D.** Ngày 2026-12-25 phần giao diện chuyển thành T39 (mục 11) và được làm trước; mục này chỉ còn phần 3D. Nội dung chốt 2026-12-21: giao diện hiện còn thô; làm đẹp cả thế giới 3D lẫn giao diện (HUD, menu, các màn), **ưu tiên thế giới 3D**; tham khảo cảm giác thế giới mở của GTA (ánh sáng, không khí, độ dày chi tiết), không sao chép tài sản hay nhận diện của game đó. Kế hoạch chi tiết, chia task và câu hỏi (giữ phong cách chibi tới đâu, hiệu ứng hậu kỳ có cần thư viện mới không) sẽ lập khi bắt đầu; vẫn giữ mục tiêu 60fps laptop tầm trung, 30fps điện thoại.
- [ ] **T30 H2 (M3) Hoạt cảnh tại điểm hộ chiếu.** Người dùng chốt 2026-12-08: dừng ở mỗi điểm đóng dấu thì có một cảnh quay riêng cho địa điểm đó: camera lướt quanh công trình/cảnh đặc trưng, nhân vật tạo dáng, kết bằng con dấu hộ chiếu. Mỗi điểm một định nghĩa trong `packages/content`; chỉ phát lần đầu đóng dấu, xem lại được từ hộ chiếu. Bỏ qua được, không đổi kết quả mô phỏng.
- [ ] **T25 Nhạc nhóm: đề xuất và bình chọn bài.** Người dùng chốt 2026-12-08: cả phòng có **một danh sách chung** (tối đa 30 bài YouTube); ai cũng thêm được (tìm theo tên hoặc dán link); mỗi người 1 phiếu 👍 cho mỗi bài (bấm lại để bỏ); người thêm bài tự có 1 phiếu; thêm bài trùng video đang có trong danh sách = bỏ phiếu cho bài đó; xếp theo phiếu giảm dần, bằng phiếu thì bài thêm trước lên trước. **Phát đồng bộ cả phòng**: một máy giữ nhịp (chủ phòng; chủ phòng rời thì người vào phòng sớm nhất còn lại) phát bài nhiều phiếu nhất, bài phát xong bị xoá khỏi danh sách; chỉ chủ phòng được tạm dừng/bỏ qua bài. Vào phòng thì nhạc nhóm tự bật; mỗi người có nút tắt nhạc nhóm để nghe radio/danh sách riêng. Máy giữ nhịp gửi toàn bộ trạng thái (danh sách + bài đang phát + thời điểm bắt đầu + đồng hồ lúc gửi) khi có thay đổi và khi có người vào phòng, ≤ 5 tin/giây; máy khác tua theo, lệch > 3 giây thì tua lại (chấp nhận lệch vài giây).
  - [x] GA (M2): test chấp nhận logic nhạc nhóm (shared). Test trước.
  - [x] GB (M2): code shared cho GA.
  - [ ] GC1 (M2): test chấp nhận đồng bộ nhạc nhóm qua tín hiệu phòng (web/net). Test trước.
  - [ ] GC2 (M2): code đồng bộ nhạc nhóm + loại tín hiệu `music`.
  - [ ] GD (M2): trình phát theo nhạc nhóm (tua, bám vị trí, hết bài báo máy giữ nhịp).
  - [ ] GE (M3): tab "Nhóm" trong bảng nhạc, i18n, e2e hai tab.
  - Ghi chú: GA (08aee64) và GB (39e0d05) xong trên nhánh `feat/group-music` ở máy, chưa push; nhánh có trước giao diện mới T28 nên cần cập nhật theo `main` trước khi làm tiếp.

## 11. T39: Giao diện mới và lý do quay lại

**Người dùng chốt 2026-12-25:** làm **tất cả** 20 ý Claude đã gợi ý và **đổi toàn bộ giao diện theo bốn màn vẽ thử**, vì giao diện cũ xấu.

![Màn mở đầu](docs/ui-v2/mo-man-sang.png)

Các màn còn lại: [mở đầu buổi chiều](docs/ui-v2/mo-man-chieu.png) · [lái xe](docs/ui-v2/lai-xe.png) · [nhật ký](docs/ui-v2/nhat-ky.png) · [ảnh dọc](docs/ui-v2/nhat-ky-anh-doc.png) · [lời mời](docs/ui-v2/loi-moi.png) · [đã lên xe](docs/ui-v2/loi-moi-len-xe.png). Màu, chữ, nút, hình và file cần sửa: [docs/ui-v2-design.md](docs/ui-v2-design.md).

**Claude hiểu câu "làm tất cả" là đồng ý cả ba điều đã hỏi:** (1) làm giao diện trước, phần thế giới 3D của T33 dời lại; (2) thu gọn cụm đồng hồ đã chốt ở T28; (3) bạn bè được vào phòng khi đoàn đã chạy.

### 11.1 Luật chung

- **Bản vẽ là chuẩn.** Màn nào chưa có bản vẽ thì ghép từ cùng bộ nút, thẻ, hình và màu, không tự nghĩ kiểu mới.
- Mỗi giai đoạn là một nhánh và một PR, xong là chơi được ngay. Mỗi việc nhỏ chạm ≤ 5 file.
- Luật chơi, dữ liệu lưu và chơi nhóm: **viết test trước**, người viết test khác người viết code.
- Màn hình nào cũng chụp ở 3 cỡ: máy tính 1280×720, điện thoại ngang 844×390, điện thoại dọc 390×844. Nút chạm ≥ 44 px, dùng được bằng bàn phím, chữ có đủ Việt/Anh.
- Không thêm thư viện, không đổi database. Nếu lúc làm thấy bắt buộc thì dừng lại hỏi.
- Bản lưu và hộ chiếu cũ phải mở được sau mỗi giai đoạn.
- Không làm: điểm danh, đếm ngược gây áp lực, xếp hạng tốc độ, vật phẩm trả tiền.

### 11.2 Các giai đoạn

Cỡ: S nhỏ, M vừa, L lớn. "Cần" là việc phải xong trước.

| GĐ | Người chơi được gì | Cỡ | Cần | Trạng thái |
|---|---|---|---|---|
| **0** | Hết các lỗi vướng mắt dễ thấy nhất | S | T36 đã merge | [ ] |
| **1** | Bộ màu, chữ, nút, hình vẽ mới (nền cho mọi màn) | M | GĐ 0 | [x] |
| **2** | Mở game là thấy núi, bấm một nút là đi | M | GĐ 1 | [ ] |
| **3** | Lái được trên điện thoại | M | GĐ 1 | [ ] |
| **4** | Màn hình lái thoáng, chỉ hiện thứ cần | M | GĐ 3 | [ ] |
| **5** | Mọi màn còn lại mang giao diện mới | L | GĐ 1 (5.6 cần GĐ 2) | [ ] |
| **6** | Về đích có nhật ký và ảnh dọc để khoe | L | GĐ 1, dấu ở 5.3 | [x] |
| **7** | Gửi link là bạn bè ngồi sau xe | M | GĐ 2, 5.6 | [ ] |
| **8** | Dừng xe là gặp người thật | M | GĐ 5.1 | [ ] |
| **9** | Ngắm đèo: chờ nắng, máy quay như phim, tiếng vọng | M | GĐ 4 | [ ] |
| **10** | Thấy chuyện từ xa rồi mới chọn ghé | M | GĐ 0, T36 | [ ] |
| **11** | Người từng được giúp nhớ bạn | M | GĐ 2, 6 | [ ] |
| **12** | Chặng ngắn: từ con dấu, đố bạn, ảnh thật cạnh ảnh chibi | L | GĐ 2, 5.3; 12.4 cần GĐ 7 | [ ] |
| **13** | Ảnh đoàn cùng nhảy | M | GĐ 5.4 | [ ] |

Người dùng thấy giao diện đổi rõ từ GĐ 2, và mọi màn cũ được thay khi xong GĐ 5, trừ màn tổng kết chuyến: màn này được thay hẳn bằng nhật ký ở GĐ 6.

### 11.3 Chi tiết từng giai đoạn

**GĐ 0: Sửa nhỏ**

- [x] 0.1 Ghim nút "Tiếp theo" luôn thấy ở màn chuẩn bị, mọi cỡ màn hình.
- [x] 0.2 Trên máy cảm ứng, ẩn gợi ý phím và dòng FPS.
- [x] 0.3 "Nhấn E để ghé" thành một nút chạm ở mép dưới, không che đầu nhân vật. Phím `E` vẫn dùng được.
- *Xong khi:* chụp 3 cỡ màn hình thấy đủ nút, đầu nhân vật không bị che; người chơi cảm ứng ghé được quán.
- *Ghi chú (2026-12-28, nhánh `feat/t39-0-small-fixes`, nối tiếp `feat/t39-title`, chờ người dùng chơi thử theo `docs/playtest-t39-0.md`):* lý do không đi tiếp được (thiếu tiền, balo đầy) nằm ngay cạnh nút ghim; giữ phím Enter không còn trôi qua câu hỏi xoá chuyến đang dở ở màn chuẩn bị. Để lại: lời hướng dẫn trong mini game vẫn nhắc phím (làm ở 5.7–5.9); trên máy dọc rất nhỏ (360×640) đồng hồ tốc độ che người lái như trước (làm ở GĐ 4).

**GĐ 1: Nền phong cách**

- [x] 1.1 Tách `hud.css` (hơn 3.100 dòng) thành file theo từng màn. Chỉ chuyển chỗ, hình ảnh phải y như cũ. *(2026-12-29: 25 file trong `styles/hud/`, `hud.css` chỉ còn danh sách import theo đúng thứ tự; CSS sau build giống bản cũ từng byte.)*
- [x] 1.2 Bảng màu, hai font mới, nút dày có bóng, thẻ, ô nhập, thanh trượt.
- [x] 1.3 Dải thổ cẩm, cột cây số QL4C và bộ hình vẽ nét thay emoji.
- [x] 1.4 Trang xem thử `?ui=1` bày đủ các món trên. **Dừng để người dùng xem** rồi mới làm tiếp. *(Người dùng duyệt 2026-12-29.)*
- *Ghi chú 1.2–1.4 (2026-12-29, nhánh `feat/t39-1-style`):* hai màu trong bản vẽ được làm sậm một chút khi có chữ kem ở trên để đủ tương phản 4,5: đỏ cột cây số `#d8402f` → `#cc3a2a`, hồng `#d8447a` → `#c93a6c`. Bộ hình có 81 hình nét. Chưa màn nào trong game đổi giao diện, trừ màn mở đầu vốn đã dùng bộ này và giữ nguyên hình ảnh.
- *Xong khi:* người dùng duyệt trang xem thử; chữ tiếng Việt đủ dấu; chữ trên nền màu dễ đọc (tương phản ≥ 4,5).

**GĐ 2: Mở game là thấy núi**

- [x] 2.1 Gom đường vào game của khoảng 30 file test e2e vào một hàm chung, làm trên màn chuẩn bị hiện tại và test vẫn xanh. Nhờ vậy khi có màn mở đầu chỉ sửa một chỗ. Không bớt phép kiểm tra nào.
- [x] 2.2 Cảnh Hà Giang vẽ bằng SVG: 6 mùa đổi màu thung lũng, thanh giờ đổi màu trời. Cảnh nhẹ nên hiện trước khi phần 3D tải xong.
- [x] 2.3 (test trước) Luật "đi ngay": xe, đồ và độ khó chọn sẵn, đủ tiền, đủ chỗ trong balo; người đã chơi thì lấy lựa chọn lần trước.
- [x] 2.4 Màn mở đầu: Lên đường, Rủ bạn đi cùng, Hộ chiếu của tôi, chọn mùa, chọn giờ. Có chuyến dở thì nút lớn là "Đi tiếp". Thêm lối nhỏ "Chuẩn bị kỹ".
- *Ghi chú 2.1–2.4 (2026-12-28, nhánh `feat/t39-title`, chờ người dùng chơi thử theo `docs/playtest-t39-2.md`):* làm trước GĐ 0 và GĐ 1 theo yêu cầu, chỉ lấy phần nền mà màn này cần (`styles/tokens.css`, `ui/Button`, `ui/BrocadeStrip`). Lần đầu bấm "Lên đường" là đi mức Thư giãn với Wave 110, mặc định 7:00. Thêm so với bản vẽ: nút VI/EN, lối "Chuẩn bị kỹ", dòng độ khó và xe sẽ dùng, quầng chàm mờ sau chữ để dễ đọc lúc bình minh. Phần 3D tải sau màn mở đầu.
- [x] 2.5 Màn chuẩn bị 4 bước và chọn nhân vật đổi sang giao diện mới, mở từ "Chuẩn bị kỹ".
- *Xong khi:* từ lúc mở trang tới lúc xe lăn bánh chỉ cần một lần bấm; đổi mùa thì cả màn mở đầu và thế giới 3D cùng mùa; chuyến đang dở không bị mất.

**GĐ 3: Lái trên điện thoại**

- [x] 3.1 (test trước) Ghép điều khiển chạm với bàn phím: ga, phanh, lái; nhấc tay là nhả; đổi tab hay có cuộc gọi thì không kẹt ga.
- [x] 3.2 Nút Ga, Phanh và bệ lái theo bản vẽ, cho máy cầm ngang. Kéo ở nửa trên màn hình vẫn là nhìn quanh.
  - Ghi chú 3.1 và 3.2: ngón thứ hai bấm nút khác khi đang giữ ga vẫn ăn, đúng một lần. Cầm ngang thì bản đồ nhỏ tạm ẩn; mở YouTube thì khung chat che mất đồng hồ; vài nút nhỏ hơn 44 px. Ba chỗ này sửa ở GĐ 4.
  - Đã sửa kèm: hết đường ngay giữa một bước chạy (quay đầu ở km 0, đi quá cột cờ Lũng Cú) từng làm hình đứng cứng, bàn phím cũng bị.
- [x] 3.3 Bản cầm dọc: vẽ thử, người dùng xem, rồi làm. *(Người dùng duyệt bản vẽ 2026-12-29: bệ lái bên trái, Phanh nằm trên Ga. Ảnh `doc-*.png` trong [docs/ui-v2/lai-xe-doc-va-may-tinh](docs/ui-v2/lai-xe-doc-va-may-tinh/).)*
- [x] 3.4 Nút vẫy tay, còi, chụp ảnh nằm vừa tầm ngón cái.
- *Xong khi:* trên điện thoại thật đi được từ TP Hà Giang tới Dốc Bắc Sum chỉ bằng chạm, dùng hai ngón cùng lúc được, đạt 30 fps.

**GĐ 4: Màn hình lái thoáng**

- [x] 4.1 (test trước) Luật lúc nào hiện gì: xăng, sức, đói, khát chỉ hiện khi vừa tụt mức hoặc thấp; cảnh báo nguy hiểm luôn hiện.
- [x] 4.2 Vẽ thử màn lái trên **máy tính** (bản vẽ hiện chỉ có điện thoại ngang), người dùng xem, rồi làm cụm mới: tốc độ, biển điểm sắp tới, dải độ cao, thẻ "Xăng còn 38%". *(Người dùng duyệt bản vẽ 2026-12-29: bản đồ nhỏ chỉ hiện khi dừng xe hoặc bấm N; giờ, ví, bốn mức và hàng phím cũng chỉ hiện khi dừng. Ảnh `may-*.png` cùng thư mục.)*
- [x] 4.3 Cài đặt có mục "Luôn hiện đủ đồng hồ". Các nút đã ghim ở T28 vẫn giữ.
- [x] 4.4 Menu, cài đặt, thông báo và cụm đi đôi theo giao diện mới; đủ ba cỡ màn hình. *(PR #70, 2026-12-31.)*
- *Ghi chú 3.3–4.3 (2026-12-29, nhánh `feat/t39-4-ride-screen`, chờ người dùng chơi thử theo [docs/playtest-t39-4.md](docs/playtest-t39-4.md)):* cầm ngang chưa có bản vẽ lúc dừng xe nên làm theo bản cầm dọc. Nút Ga và bệ lái sậm hơn bản vẽ một chút để chữ dễ đọc. Dòng FPS chỉ còn trên máy tính lúc dừng. Số tiền viết theo ngôn ngữ đang chọn ở mọi màn. Máy quay khi lên dốc đã sửa ở PR #69. Để lại: trang chưa bật `viewport-fit=cover` nên máy có tai thỏ chưa chừa lề đúng; người dùng chốt 2026-12-31 làm bản máy tính trước, phần này lùi lại sau.
- *Xong khi:* chạy đều thì không ô nào che người lái ở cả ba cỡ; xăng thấp thì thấy cảnh báo ngay.

**GĐ 5: Thay giao diện mọi màn còn lại**

- [x] 5.1 Ở điểm dừng: menu điểm dừng, phần nhận nhiệm vụ, thẻ sự kiện, thuê xe, chọn xe khách. [Checklist chơi thử](docs/playtest-t39-5-1.md)
- [ ] 5.2 Đồ và nhiệm vụ: balo, sổ nhiệm vụ, thông báo nhiệm vụ, tủ kỷ vật.
- [x] 5.3 Hộ chiếu và tài khoản; vẽ 11 con dấu khác nhau, mỗi địa danh một hình.
- [ ] 5.4 Bản đồ lớn, bản đồ nhỏ, dấu trên đường; chụp ảnh và chụp nhóm.
- [ ] 5.5 Nhạc, YouTube, trò chuyện.
- [x] 5.6 Phòng nhóm, vào lại phòng, chờ chơi đôi, màn hoạt cảnh. [Checklist chơi thử](docs/playtest-t39-5-6.md)
- [ ] 5.7 Khung mini game và bảng nhịp, kèm MG1 làm mẫu.
- [ ] 5.8 MG2, MG3, MG4, MG5 theo mẫu.
- [ ] 5.9 MG6, MG7, MG8, MG9, MG10 theo mẫu.
- [ ] 5.10 Rà lại: không còn màu, nút kiểu cũ hay emoji trong giao diện (trừ biểu cảm người chơi gửi trong trò chuyện và màn tổng kết chờ GĐ 6); xoá CSS không dùng.
- *Xong khi:* chụp đủ mọi màn trong bảng ở `docs/ui-v2-design.md`, đặt cạnh nhau trông như một game.

**GĐ 6: Nhật ký chuyến đi**

- [x] 6.1 (test trước) Ghi thêm trong chuyến: đường đã đi, số lần ngã và chỗ ngã đau nhất, người đã giúp. Đều là mục tuỳ chọn để bản lưu cũ vẫn mở được.
- [x] 6.2 (test trước) Cất chuyến đã xong trên máy người chơi, trước khi xoá bản lưu đang chạy. Hiện nay về đích là mất hết.
- *Ghi chú 6.1–6.2 (2026-12-29, nhánh `feat/t39-6-trip-history`):* làm trước vì chưa đụng giao diện; người chơi chưa thấy gì mới cho tới 6.3. Đường đi lưu thành từng đoạn, chính xác tới 50 m, tối đa 300 đoạn. Giữ 30 chuyến gần nhất; máy hết chỗ thì bỏ chuyến cũ nhất, không đụng bản lưu đang chạy. "Người đã giúp" lấy từ các nhiệm vụ đã xong. Chuyến thử bằng tham số trên địa chỉ (`?km=`...) không được cất. Còn lại: tài xế rơi vực thì người ngồi sau chưa được tính là ngã (máy tài xế chưa báo sang, có từ trước). Khi làm 6.3: chuyến bắt đầu từ trước bản này chỉ có nửa đường đi và có thể ghi thiếu lần ngã; nhận ra bằng cách so tổng các đoạn với `sim.odometerM`, đừng ghi chắc "0 lần ngã".
- [x] 6.3 Trang trái: tên chuyến, ba con số, bản đồ và dải độ cao vẽ theo đường thật đã đi, nút xem lại đường đi.
- [x] 6.4 Trang phải: ảnh kiểu polaroid, người đã gặp và câu họ nói, con dấu cuối tự tay đóng.
- *Ghi chú 6.3–6.4 (2026-12-31, nhánh `feat/t39-6-journal`):* [checklist chơi thử](docs/playtest-t39-6.md). Màn mở đầu có thêm lối "Đọc lại nhật ký chuyến gần nhất". Đường ghi được ngắn hơn đồng hồ quá 50 m mỗi đoạn cộng 2% thì trang nói rõ là chỉ có một phần đường. Đóng dấu bằng tay chỉ là nghi thức: dấu đã vào hộ chiếu từ lúc ghé, không bấm cũng không mất.
- [x] 6.5 Ảnh dọc để lưu về máy hoặc gửi cho bạn; máy không hỗ trợ gửi thì tải ảnh. Có ghi "© OpenStreetMap contributors".
- *Xong khi:* chuyến không chụp ảnh, không giúp ai, hay về bằng xe khách vẫn ra nhật ký đẹp; tải lại trang không mất nhật ký.

**GĐ 7: Link mời "sau xe còn trống một chỗ"**

- [ ] 7.1 (test trước) Đổi luật phòng: đoàn đã chạy vẫn vào được để ngồi sau. Phòng đủ 10 người, xe hết chỗ, link quá 24 giờ thì báo rõ lý do.
- [ ] 7.2 Link có sẵn mã phòng, nút "Chép link" và "Gửi cho bạn".
- [ ] 7.3 Màn lời mời theo bản vẽ: gõ tên, chọn màu mũ, lên xe.
- [ ] 7.4 Xe đang chạy thì người mới đứng chờ bên đường phía trước, dùng lại phần đón người của T31.
- [ ] 7.5 Người ngồi sau có ba nút: Thả tim, Chỉ đường, Chụp ảnh.
- [ ] 7.6 Ảnh xem trước khi dán link vào Zalo, Messenger (một ảnh chung cho mọi link).
- *Xong khi:* thử bằng hai máy thật qua Supabase, một người mở link bằng điện thoại, ngồi được lên xe đang giữa chuyến.

**GĐ 8: Dừng xe là gặp người**

- [x] 8.1 Chỗ đứng và dáng của 12 người nhờ việc, khai báo trong `packages/content`.
- [x] 8.2 Dựng 12 người ở điểm dừng bằng khung nhân vật đang có. Trang phục theo nghề và tuổi, người dùng duyệt ngày 2026-12-28.
- [ ] 8.3 Máy quay hạ ngang tầm mắt; người nói từng câu trong bong bóng; chọn nhận hoặc để lúc khác. Bấm nhanh để bỏ qua.
- [ ] 8.4 Đưa đồ tận tay khi nhận và khi giao. Các việc khác của điểm dừng thành một hàng nút phía dưới.
- *Xong khi:* cả 12 nhiệm vụ nhận và trả được qua người; luật và phần thưởng của T34 không đổi.

**GĐ 9: Ngắm đèo**

- [ ] 9.1 Vách núi vọng tiếng còi ở Mã Pí Lèng; vách càng xa tiếng về càng chậm.
- [ ] 9.2 **Buông tay ngắm đèo:** đang tự lái mà không chạm gì thì màn hình ẩn bớt, máy quay đổi góc theo cảnh. Chạm là về như cũ.
- [ ] 9.3 (test trước) **Tắt máy, chờ nắng:** dừng xe rồi giữ tay thì giờ trôi nhanh, đói và khát vẫn tính đúng; thả ra là dừng.
- [ ] 9.4 Màn chờ nắng và lối vào chụp ảnh.
- *Xong khi:* chờ được tới hoàng hôn ở Mã Pí Lèng rồi chụp; máy quay không chui vào núi; cảnh báo nguy hiểm vẫn hiện.

**GĐ 10: Chuyện thấy từ xa**

- [x] 10.1 (test trước) Sự kiện có người hoặc vật (ngô nướng, mời trà, trẻ em, chợ, mùa gặt, bánh tam giác mạch) được đặt sẵn ở phía trước thay vì bật ra giữa đường. Hỏng xe, mưa, sương mù giữ như cũ.
- [x] 10.2 Vẽ dấu hiệu nhìn từ xa: khói bếp, người vẫy, gian hàng.
- [x] 10.3 Nút "Ghé" khi tới gần; không bấm thì chạy qua, không bị dừng xe. [Checklist chơi thử](docs/playtest-t39-10.md)
- *Xong khi:* chạy qua không ghé thì xe không khựng; số lần gặp sự kiện mỗi chuyến gần như cũ.

**GĐ 11: Người cũ nhớ bạn**

- [ ] 11.1 (test trước) Sổ nhớ qua các chuyến: đã giúp ai, tấm ảnh nào đã tặng. Ảnh tặng có bản nhỏ riêng nên xoá khỏi album vẫn còn.
- [ ] 11.2 **Thư anh Tuấn mang về:** phong bì trên màn mở đầu, thư ngắn của người đã giúp. Không lá nào hết hạn.
- [ ] 11.3 **Lời hứa được giữ:** hoa của bà Dính nở ở chuyến sau, ảnh của bạn dán trên tường chú Páo.
- *Xong khi:* xong nhiệm vụ ở chuyến một, chuyến hai thấy đúng thư, đúng hoa, đúng ảnh.

**GĐ 12: Chặng ngắn**

- [ ] 12.1 (test trước) Kiểu "chuyến phụ": bắt đầu ở km, giờ, mùa bất kỳ và **không ghi đè chuyến chính** đang dở.
- [ ] 12.2 **Chạm con dấu, lên đường:** bấm dấu đã có trong hộ chiếu để đi một chặng ngắn từ đó.
- [ ] 12.3 **Ảnh thật cạnh ảnh chibi:** chọn ảnh cũ, chọn địa danh, chụp cho khớp, ghép thành một tấm. Ảnh thật chỉ nằm trên máy người chơi, không gửi đi đâu.
- [ ] 12.4 **Đố bạn khúc nào:** link mở đúng khúc đường, giờ, mùa, thời tiết; bạn bè ghim lên bản đồ và biết lệch bao nhiêu km.
- *Xong khi:* chơi xong cả ba kiểu, chuyến chính vẫn tiếp tục đúng chỗ cũ; link hỏng hoặc sai số thì báo rõ, không treo.

**GĐ 13: Ảnh đoàn cùng nhảy**

- [ ] 13.1 (test trước) Xếp hàng, đếm 3-2-1, lúc bấm nhảy của từng người, gửi qua phòng trong hạn mức hiện có.
- [ ] 13.2 Dáng nhảy và đứng hàng; cả đoàn nhận tấm ảnh cùng bố cục; chụp lại được.
- *Xong khi:* thử ba máy, một người mạng chậm hoặc rời phòng thì vẫn chụp được.

**Kết mỗi giai đoạn:** chạy đủ lệnh kiểm tra và `format:check`, review đối kháng, so ảnh với bản vẽ, viết checklist chơi thử `docs/playtest-t39-<số>.md`. Người dùng chơi thử rồi mới merge.

### 11.3b Thế giới 3D theo kiểu đã duyệt

Người dùng duyệt vòng 1 của bản demo và bảo đưa vào game ngày 2026-12-25 ([ảnh đã duyệt](docs/ui-v2/mo-hinh-3d/)). Phần này đi trước các giai đoạn ở trên, làm trên nhánh `feat/t39-3d-look`.

- [x] Trời vẽ, ánh sáng hai tông, núi đá vôi, biển mây.
- [x] Đường hai chiều có vạch, bo cua, mép bê tông; cọc tiêu, cột cây số đọc được, cỏ hoa ven đường.
- [x] Người lái, người ngồi sau, xe số; người trong hoạt cảnh; 8 màu áo đậm hơn.
- [x] Người đi đường, đàn dê, trâu, chó, gà; 12 người giao nhiệm vụ đứng ở điểm dừng.
- [x] Nhà, cây, ruộng, hoa, công trình ở điểm dừng và địa danh.
- [x] Xe máy ngược chiều, xe tải, xe khách; Exciter 150 và XR150 có hình riêng, người dùng duyệt ngày 2026-12-28.
- [x] Chuyến mới xuất phát ở làn bên phải (cách tim đường 1,6 m) thay vì giữa đường. Bản lưu cũ giữ nguyên chỗ đã lưu.
- [x] Cảnh của hai trò lùa dê và chèo thuyền.
- [ ] Người dùng chơi thử theo [checklist](docs/playtest-t39-3d.md).
- [x] Sửa tốc độ khung hình ngày 2026-12-28. Đo ở 1920×1080 trên Intel UHD 630, xe tự lái 30 giây, so với bản T39 ngay trước đó: km 3 từ 7–13 lên 50–58 fps, km 45 từ 5–11 lên 47–53, km 58,9 từ 26–36 lên 48–59, km 138 từ 30–34 lên 49–56.
- [x] Tự lái không còn lao khỏi đường ở km 59,39 và các khúc cua gắt khác (trước đó 44 chỗ trên toàn mạng đường). Còn lại: khi phanh bị mòn, đoạn dốc nhất ở Mã Pí Lèng (km 152–156) vẫn có thể trôi khỏi đường vì phanh không đủ sức.
- Chưa đạt: 60 fps ổn định trên máy chỉ có card đồ họa tích hợp như UHD 630. Ở đó game tự giảm độ nét xuống 60–72% nên hình hơi mềm.
- Chưa đạt: mỗi người bạn trong nhóm (người và xe) tốn khoảng 17.000 tam giác, mục tiêu là dưới 8.000. Giảm bằng cách bớt cạnh thì bánh xe thành đa giác mà vẫn còn 11.000; muốn đạt phải dựng một mẫu riêng cho xe ở xa. Làm nếu chơi thử nhóm đông bị giật.
- Chưa làm: xe của bạn trong nhóm vẫn vẽ là xe số, vì tin nhắn nhóm chưa mang loại xe. Người giao nhiệm vụ luôn đứng ở điểm dừng, kể cả khi việc đã xong; phần này làm cùng 8.3.

### 11.4 Đối chiếu đủ 20 ý

| Ý đã gợi ý | Ở đâu | Ý đã gợi ý | Ở đâu |
|---|---|---|---|
| Mở game là thấy núi | GĐ 2 | Lời hứa được giữ | 11.3 |
| Lái được trên điện thoại | GĐ 3, 4 | Thư anh Tuấn mang về | 11.2 |
| Dừng xe là gặp người | GĐ 8 | Chạm con dấu, lên đường | 12.2 |
| Về đích có thứ để khoe | GĐ 6 | Ảnh đoàn cùng nhảy | GĐ 13 |
| Link mời sau xe | GĐ 7 | Ghim nút "Tiếp theo" | 0.1 |
| Ảnh thật cạnh ảnh chibi | 12.3 | Ẩn gợi ý phím, FPS | 0.2 |
| Đố bạn khúc nào | 12.4 | Nút "Ghé" chạm được | 0.3 |
| Chuyện thấy từ xa | GĐ 10 | Chép link có mã phòng | 7.2 |
| Tắt máy, chờ nắng | 9.3, 9.4 | Ảnh xem trước của link | 7.6 |
| Buông tay ngắm đèo | 9.2 | Vách núi vọng tiếng còi | 9.1 |

### 11.5 Cần người dùng chốt

Chưa cần trả lời ngay. Mỗi câu chỉ chặn giai đoạn của nó; cột giữa là cách Claude đề xuất.

| Trước GĐ | Câu hỏi và đề xuất | Trạng thái |
|---|---|---|
| 0 | Ai viết code? Người dùng chốt 2026-12-28: GĐ 0 làm **hoàn toàn bằng Claude**, không dùng Codex | [x] |
| 2 | "Lên đường" lần đầu dùng độ khó nào? Đề xuất **Thư giãn** vì xe tự ôm cua | [ ] |
| 2 | Có giữ thanh chọn giờ xuất phát? Đề xuất **giữ**, mặc định giờ hiện tại của game | [ ] |
| 3 | Trên điện thoại ở độ khó Phượt thủ có hỗ trợ ôm cua nhẹ không? Người dùng chốt 2026-12-29: **có**, còn "Thật" thì không. Mức đỡ bằng nửa Thư giãn (`touchLaneAssist`) | [x] |
| 7 | Vào giữa chuyến được đi xe riêng không? Đề xuất **chưa**, đợt này chỉ ngồi sau | [ ] |
| 7 | Duyệt ảnh xem trước của link | [ ] |
| 8 | Duyệt trang phục 12 người. Đề xuất vẽ theo nghề và tuổi, không suy ra dân tộc từ tên | [x] |
| 9 | Chờ nắng khi đi nhóm? Đồng hồ mỗi người chạy riêng, nên đề xuất **chỉ khi đi một mình** ở đợt đầu | [ ] |
