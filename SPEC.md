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
| **T33** | Làm đẹp thế giới 3D rồi tới giao diện (mục 10) | Đã duyệt, chưa lập kế hoạch chi tiết |
| **T30 H2** | Hoạt cảnh tại điểm hộ chiếu (mục 10) | Làm được rồi (T32 đã xong) |
| **T25** | Nhạc nhóm (mục 10) | Dở dang trên nhánh `feat/group-music` |

**Thứ tự (người dùng chốt 2026-12-22):** T34 làm **song song** với phần thế giới 3D của T33. Giao diện nhiệm vụ ban đầu đơn giản, sau đó được làm đẹp cùng phần giao diện của T33.

**Thứ tự đề xuất cho T35–T38** (chưa chốt), chia hai luồng để không sửa cùng file:

| Đợt | Luồng luật chơi, giao diện | Luồng thế giới 3D |
|---|---|---|
| 1 | T34 nhiệm vụ (N1–N5) | T33 phần ánh sáng, không khí |
| 2 | T35 âm thanh và còi | T37 khoảnh khắc hiếm (dùng ánh sáng mới của T33) |
| 3 | T38 khung chung, MG1, đợt A và B | T36 đường có sự sống |
| 4 | T34 N6 kỷ vật; T33 phần giao diện | T38 đợt C; T30 H2 hoạt cảnh điểm hộ chiếu |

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
| Lái và ngã | Lái tự do trên mạng đường, ra ngoài đường ≤ 50 m. Ngã 3 mức theo tốc độ, có chấn thương. Vực có cảnh báo và cứu hộ |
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

- [ ] **T33 Làm đẹp thế giới 3D và giao diện.** Người dùng chốt 2026-12-21: giao diện hiện còn thô; làm đẹp cả thế giới 3D lẫn giao diện (HUD, menu, các màn), **ưu tiên thế giới 3D**; tham khảo cảm giác thế giới mở của GTA (ánh sáng, không khí, độ dày chi tiết), không sao chép tài sản hay nhận diện của game đó. Kế hoạch chi tiết, chia task và câu hỏi (giữ phong cách chibi tới đâu, hiệu ứng hậu kỳ có cần thư viện mới không) sẽ lập khi bắt đầu; vẫn giữ mục tiêu 60fps laptop tầm trung, 30fps điện thoại.
- [ ] **T30 H2 (M3) Hoạt cảnh tại điểm hộ chiếu.** Người dùng chốt 2026-12-08: dừng ở mỗi điểm đóng dấu thì có một cảnh quay riêng cho địa điểm đó: camera lướt quanh công trình/cảnh đặc trưng, nhân vật tạo dáng, kết bằng con dấu hộ chiếu. Mỗi điểm một định nghĩa trong `packages/content`; chỉ phát lần đầu đóng dấu, xem lại được từ hộ chiếu. Bỏ qua được, không đổi kết quả mô phỏng.
- [ ] **T25 Nhạc nhóm: đề xuất và bình chọn bài.** Người dùng chốt 2026-12-08: cả phòng có **một danh sách chung** (tối đa 30 bài YouTube); ai cũng thêm được (tìm theo tên hoặc dán link); mỗi người 1 phiếu 👍 cho mỗi bài (bấm lại để bỏ); người thêm bài tự có 1 phiếu; thêm bài trùng video đang có trong danh sách = bỏ phiếu cho bài đó; xếp theo phiếu giảm dần, bằng phiếu thì bài thêm trước lên trước. **Phát đồng bộ cả phòng**: một máy giữ nhịp (chủ phòng; chủ phòng rời thì người vào phòng sớm nhất còn lại) phát bài nhiều phiếu nhất, bài phát xong bị xoá khỏi danh sách; chỉ chủ phòng được tạm dừng/bỏ qua bài. Vào phòng thì nhạc nhóm tự bật; mỗi người có nút tắt nhạc nhóm để nghe radio/danh sách riêng. Máy giữ nhịp gửi toàn bộ trạng thái (danh sách + bài đang phát + thời điểm bắt đầu + đồng hồ lúc gửi) khi có thay đổi và khi có người vào phòng, ≤ 5 tin/giây; máy khác tua theo, lệch > 3 giây thì tua lại (chấp nhận lệch vài giây).
  - [x] GA (M2): test chấp nhận logic nhạc nhóm (shared). Test trước.
  - [x] GB (M2): code shared cho GA.
  - [ ] GC1 (M2): test chấp nhận đồng bộ nhạc nhóm qua tín hiệu phòng (web/net). Test trước.
  - [ ] GC2 (M2): code đồng bộ nhạc nhóm + loại tín hiệu `music`.
  - [ ] GD (M2): trình phát theo nhạc nhóm (tua, bám vị trí, hết bài báo máy giữ nhịp).
  - [ ] GE (M3): tab "Nhóm" trong bảng nhạc, i18n, e2e hai tab.
  - Ghi chú: GA (08aee64) và GB (39e0d05) xong trên nhánh `feat/group-music` ở máy, chưa push; nhánh có trước giao diện mới T28 nên cần cập nhật theo `main` trước khi làm tiếp.
