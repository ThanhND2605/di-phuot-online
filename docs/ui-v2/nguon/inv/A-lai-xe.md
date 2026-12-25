# A — Mọi thứ trên màn hình KHI ĐANG LÁI

Tài liệu kiểm kê cho người thiết kế. Người đọc không cần xem mã.

## 0. Cách đọc

- Chữ trong ngoặc “…” là chữ nguyên văn game đang hiện (tiếng Việt). Dấu `{…}` là chỗ game thay bằng dữ liệu.
- **tính ra** = số tôi tự tính từ số trong mã. Mọi số khác lấy thẳng từ mã.
- **chưa rõ** = tôi không xác định được, có ghi file:dòng.
- Đường dẫn file viết tắt: `hud/…`, `ride/…`, `world/…` nằm trong `apps/web/src/`; `shared/…` nằm trong `packages/shared/src/`; `content/…` nằm trong `packages/content/src/`.
- Ảnh chụp nằm trong thư mục `screenshots/`. Vài ảnh đã cũ (ví dụ `t35-settings-1280.png` chưa có nút 📣 và 👋). Chỗ nào ảnh khác mã thì tin mã.
- Các bảng dùng chung (độ khó, giá, độ dài tên, phím) đặt ở mục 1–9. Từng thành phần ở mục 10 trỏ về các bảng đó.

---

## 1. Toàn cảnh khung hình hiện nay

Game vẽ cảnh 3D kín màn hình, camera ở sau xe 6,5–8 m, cao 3,2 m, nên **chiếc xe luôn nằm giữa màn hình, nửa dưới** (khoảng 48%–85% chiều cao ở khung 1280×720, xem `autopilot-arrived.png`). Mọi thứ dưới đây nằm đè lên cảnh.

| Vùng | Thành phần | Vị trí trên máy tính (px) | Vị trí trên điện thoại rộng ≤ 600 px |
| --- | --- | --- | --- |
| Trên trái | Tên game + bản đồ nhỏ 180×180 | trên 22, trái 24 | trên 12, trái 12, bản đồ 124×124 |
| Trên phải | Thẻ giờ, thứ, thời tiết | trên 24, phải 24 | trên 12, phải 12 |
| Phải, dưới thẻ giờ | Hàng nút ghim 48×48, cách nhau 8 | trên 180, phải 24, một hàng ngang | trên 180, phải 12, rộng 156, ba nút mỗi hàng |
| Phải, dưới nút | Ô nhạc thu gọn | ngay dưới hàng nút, cách 8 | như bên trái |
| Phải | Nút chụp chung (chỉ đi nhóm) | trên 340 khi nút 🎵 được ghim (mặc định), nếu không thì 238 hoặc 288; phải 24; khi có bảng đi đôi thì xuống dưới 72 | cùng cách, phải 12 (ảnh `group-friend-event.png`: đè lên nút “Nhấn E để ghé”) |
| Phải | Bảng đi đôi rộng 270 | trên 260, phải 20 | như bên trái |
| Giữa trên | Lời báo khẩn (tự lái, ngã, hết xăng…) | trên 32, trái 240, phải 250 | trên 292, trái 20, phải 20 |
| Giữa trên | Thẻ nhóm + thẻ nơi sắp tới | trên 88 (thẻ nơi sắp tới đứng một mình thì ở 140) | cột trái: trên 180, trái 12, rộng 134 |
| Giữa trên | “Vực sâu!” | trên 24% | trên 24% |
| Giữa | Nút “Nhấn E để ghé”, nút gọi tiếp xăng | trên 45%, rộng tối đa 380 | trên 45%; khi có thông báo nhiệm vụ thì xuống dưới 64, cao tối đa 44 |
| Giữa dưới | Thông báo nhiệm vụ rộng tối đa 360 | trên 45% + 190 | trên 300, rộng gần hết màn |
| Giữa dưới | Lời nhắc bụi rậm | dưới 90 | dưới 90 |
| Giữa dưới | Lời báo kết quả (đổ xăng, sự kiện) | dưới 24 | dưới 24 |
| Dưới trái | Bảng đồng hồ 326 rộng: tốc độ, 4 vòng, ví, chấn thương | trái 24, dưới 65 | trái 12, dưới 118, rộng 286 |
| Dưới cùng | Dòng phím, FPS, nguồn dữ liệu | dưới 10, chữ 11 | dưới 8, chữ 10, xuống 3–4 dòng |

Khung chat (đi nhóm) đè lên phía dưới trái; ở ảnh `chat-hud.png` nó che mất hai vòng độ no và nước.

Phong cách hiện nay: nền kem `#fff9eb`, viền 3 px `#d2b99d`, bo góc 26, bóng cứng 5 px, chữ `#51443c`, phông Nunito, số cùng bề rộng (tabular). Lời báo: nền `#fff0db`, viền `#c87957`, bo 18, chữ 14 đậm.

**Toàn bộ khung lái bị ẩn** khi: đang ở chế độ chụp ảnh, chuyến đi đã kết thúc, hoặc đang chiếu đoạn phim ngắn (`hud/Hud.tsx:805`).

---

## 2. Thời gian và tốc độ (để tính thời lượng hiện chữ)

- Thời gian trong game chạy nhanh gấp 3: 1 phút thật = 3 phút game. Một phút trên đồng hồ = 20 giây thật. Một giờ game = 20 phút thật.
- Quãng đường cũng trôi nhanh gấp 3 so với số trên đồng hồ tốc độ. Đi 45 km/h thì mỗi giây thật xe trôi 37,5 m đường (tính ra).
- Vì vậy thẻ nơi sắp tới (10.14) báo trước 300 m chỉ cho người chơi khoảng 8 giây ở 45 km/h (tính ra).
- Game cập nhật số lên màn hình khoảng 10 lần mỗi giây; dữ liệu nhóm 2 lần mỗi giây; bản đồ nhỏ 5 lần mỗi giây.

---

## 3. Bảng khác nhau theo độ khó

| | “Thư giãn” | “Phượt thủ” | “Thật” |
| --- | --- | --- | --- |
| Tiền đầu chuyến (chưa trừ thuê xe) | 3.000.000 đ | 2.000.000 đ | 1.500.000 đ |
| Hao xăng | ×0,8 | ×1 | ×1,25 |
| Hao thể lực | ×0,5 | ×1 | ×1,3 |
| Hao độ no, nước | ×0,6 | ×1 | ×1,2 |
| Mòn xe | ×0,5 | ×1 | ×1,5 |
| Hết xăng | không bao giờ: xăng dừng ở 0,4 L, vòng xăng vẫn đỏ mãi | có | có |
| Hỏng xe | không | có | có, dễ gấp đôi |
| Tự lái (L) | có | có | **không** (bấm chỉ hiện lời báo) |
| Đi nhanh | có | có | **không** |
| Tự giữ làn, tự ôm cua | có | không | không |
| Mép vực | có tường vô hình, không rơi | rơi: mất 2 giờ 30 phút, trả 400.000 đ | rơi: mất 4 giờ, trả 900.000 đ; rơi lần hai khi đang chấn thương nặng thì hết chuyến |
| Sự kiện ngẫu nhiên | 1 lần / 30 km | 1 lần / 18 km | 1 lần / 12 km |

Tên ba độ khó là chữ trong game. Màn lái hiện nay **không ghi** người chơi đang ở độ khó nào.

---

## 4. Bảng giá chạm tới màn hình lái

| Thứ | Giá thật trong dữ liệu |
| --- | --- |
| Xăng | 25.000 đ một lít (đầy bình 4 L từ số 0 là 100.000 đ, tính ra) |
| Gọi người tiếp xăng | 200.000 đ, được thêm 1 L |
| Kéo xe từ vực | 400.000 đ (Phượt thủ), 900.000 đ (Thật); thiếu tiền thì trả hết số còn lại |
| Vá săm / sửa phanh / thay xích / thay nhớt | 50.000 / 120.000 / 150.000 / 100.000 đ |
| Bữa ăn | trà 10.000–20.000; cháo ấu tẩu 30.000–50.000; cơm, phở 40.000–60.000; thắng cố 65.000–95.000 đ |
| Ngủ homestay | 200.000–300.000 đ, nhân thêm theo mùa, cao nhất ×1,4 |
| Thuê xe Wave 110 / Exciter 150 / XR150 | 300.000 / 500.000 / 900.000 đ |
| Xe ôm (đi đôi, bị bỏ lại) | 8.000 đ mỗi km, thấp nhất 30.000 đ |
| Thưởng nhiệm vụ | 50.000 đến 200.000 đ mỗi việc |

Số tiền thật hay gặp trên ví ngay khi xuất phát với xe Wave: “2.700.000 đ” (Thư giãn), “1.700.000 đ” (Phượt thủ), “1.200.000 đ” (Thật). Hai người chung xe Wave ở Phượt thủ: “1.850.000 đ”. Tối đa thực tế 7 chữ số, thấp nhất “0 đ”.

---

## 5. Bảng độ dài chữ và số lượng tối đa

| Loại | Dài nhất trong dữ liệu thật | Ghi chú |
| --- | --- | --- |
| Tên quán ăn | “Cong Ty Co Phan Thao Duoc Cao Nguyen - Kapl herbes” (50 ký tự) | tiếp theo: “very good pancakes and fried rice” (33), “Panorama restaurant and hostel” (30) |
| Tên chỗ ngủ | “Ha Giang Homestay & Jungle Trekking” (35) | |
| Tên cây xăng | “Điểm tiếp xăng bổ sung Bạch Đích” (32) | thường gặp: “Petrolimex Quang Trung” (22), “PV Oil” |
| Tên tiệm sửa xe | “Honda Đức Hải” (13) | |
| Tên rất ngắn | “Bong”, “Cóm”, “CiCi”, “Su Su” | |
| Nơi không có tên | “Quán ăn · km 97.2” | mẫu: loại + “ · km ” + số có 1 chữ số lẻ, dấu chấm |
| Tên điểm dừng lớn | “Cổng trời Quản Bạ”, “Dinh thự họ Vương” (17) | tất cả 11 tên ở bảng dưới |
| Biệt danh bạn cùng nhóm | 16 ký tự | thấp nhất 1 ký tự |
| Tin nhắn chat | 200 ký tự | giữ 50 tin gần nhất |
| Lời cảm ơn nhiệm vụ | “Đây là... tôi hồi bảy tuổi! Hôm đó mẹ tôi mới mua chiếc nón. Bạn giữ chiếc nón này nhé, và nhắn bác thợ ảnh là tôi cảm ơn bác nhiều lắm.” (136) | |
| Tên bước nhiệm vụ | “Ăn cháo ấu tẩu ở quán Hoa Cương, từ 18 giờ đến trước 23 giờ” (59) | |
| Lời báo khẩn | “Hết xăng rồi! Dắt xe đến điểm tiếp sức nhé.” (43) | |

Tên quán lấy nguyên từ OpenStreetMap: lẫn chữ hoa chữ thường, thiếu dấu, có tiếng Anh. Bảng tên phải chịu được mọi kiểu, không được ép viết hoa.

**11 điểm dừng lớn** (km tính trên đường chứa nó):

| Tên | Km | Đường |
| --- | --- | --- |
| “TP Hà Giang” | 0 | chính |
| “Dốc Bắc Sum” | 28,5 | chính |
| “Cổng trời Quản Bạ” | 44,5 | chính |
| “Yên Minh” | 97,2 | chính |
| “Dốc Thẩm Mã” | 108,6 | chính |
| “Dinh thự họ Vương” | 128,9 | chính |
| “Phố cổ Đồng Văn” | 143,1 | chính |
| “Đèo Mã Pí Lèng” | 154,2 | chính |
| “Mèo Vạc” | 165,6 | chính |
| “Cột cờ Lũng Cú” | 16,3 | nhánh cụt Lũng Cú |
| “Du Già” | 69,8 | vòng về |

**5 đoạn đường**: chính “Hà Giang → Mèo Vạc (QL4C)” 165,63 km; “Sà Phìn → Ngã ba Lũng Cú” 10,71 km; “Đồng Văn → Ma Lé → Ngã ba Lũng Cú” 6,89 km; “Ngã ba Lũng Cú → Cột cờ Lũng Cú” 16,27 km (đường cụt); “Mèo Vạc → Du Già → TP Hà Giang (ĐT.176, QL34)” 137,15 km. Tên đường **không hiện ở đâu** khi lái.

**267 nơi ghé nhỏ**: 109 quán ăn (48 không tên), 90 chỗ ngủ (32 không tên), 44 tiệm sửa xe (12 không tên), 24 cây xăng (6 không tên).

---

## 6. Bảng TẤT CẢ phím của game

Phím chữ ăn theo vị trí phím (không phụ thuộc bộ gõ). Khi con trỏ đang ở ô nhập chữ thì phím lái không chạy.

### 6a. Khi đang lái

| Phím | Việc | Điều kiện, ghi chú |
| --- | --- | --- |
| W hoặc ↑ | Ga | tắt tự lái ngay, không có lời báo |
| S hoặc ↓ | Phanh | tắt tự lái ngay, không có lời báo |
| A hoặc ← | Lái trái | đứng yên thì xe xoay tại chỗ (cách duy nhất để quay đầu) |
| D hoặc → | Lái phải | như trên; đang tự lái thì chỉ đổi làn, không tắt tự lái |
| L | Bật / tắt tự lái | độ khó “Thật” chỉ hiện lời báo |
| Z / C, hoặc kéo chuột, kéo ngón tay trên cảnh | Nhìn trái / nhìn phải | nhả ra 1,5 giây thì camera tự quay về nếu xe đang chạy; xe đứng thì giữ nguyên góc nhìn |
| H | Bóp còi | tối đa 3 lần trong 5 giây |
| V | Vẫy tay | tối đa 3 lần trong 5 giây |
| E | Ghé nơi gần nhất | dưới 15 km/h; ưu tiên nơi nhỏ (quán, cây xăng…), điểm dừng lớn sau |
| B | Mở / đóng balo | Esc cũng đóng |
| Tab | Mở balo khi không có nút nào đang được chọn | rất dễ bấm nhầm |
| N | Mở bản đồ lớn; N hoặc Esc để đóng | |
| J | Mở sổ nhiệm vụ; J hoặc Esc để đóng | |
| M | Mở / đóng bảng nhạc | không chạy khi đang mở ☰ hoặc bản đồ lớn |
| P | Vào chế độ chụp ảnh | |
| Enter | Mở chat nhóm | chỉ khi đi nhóm và không có nút nào đang được chọn |

**Không có phím cho:** nút ☰, “Gọi người tiếp xăng”, điểm dừng lớn khi đang đứng cạnh một quán, “Đóng” của thông báo nhiệm vụ, mọi nút đi đôi, thuê xe, chụp chung, “Nguồn dữ liệu”.

### 6b. Trong hộp thoại và bảng

| Nơi | Phím |
| --- | --- |
| Mọi hộp thoại | Tab / Shift+Tab đi vòng các nút, Enter hoặc Space bấm nút |
| Menu ☰, menu nơi ghé, balo, bản đồ, sổ nhiệm vụ, nhạc, chat, hộ chiếu, album, hộp xác nhận | Esc đóng (sổ nhiệm vụ: Esc huỷ câu hỏi “Bạn muốn bỏ việc này?” trước rồi mới đóng) |
| Thẻ sự kiện | Esc **không** đóng, phải chọn |
| Chọn xe khách ở Mèo Vạc | 1 hoặc 2 để chọn; Esc bị chặn, không làm gì |
| Đoạn phim ngắn | Space hoặc Esc bỏ qua |
| Bản đồ lớn (khi bản đồ được chọn) | phím mũi tên kéo bản đồ, + / − phóng to thu nhỏ |
| Bảng nhạc | ← → Home End đổi thẻ nguồn nhạc, Enter tìm |
| Chat | Enter gửi, Esc đóng |

### 6c. Chế độ chụp ảnh

| Phím | Việc |
| --- | --- |
| W A S D | di chuyển máy ảnh |
| Q / E | hạ / nâng máy ảnh |
| Kéo chuột | xoay |
| 1–4 | chọn dáng (mã nhận 1–9 nhưng chỉ có 4 dáng) |
| Space hoặc Enter | chụp |
| P hoặc Esc | thoát |

### 6d. Trò chơi nhỏ (chỉ liệt kê để không trùng phím)

| Trò | Phím |
| --- | --- |
| Nướng ngô, giã bánh | Space (giã bánh nhận cả Enter) |
| Vá săm | 1–3 và Space |
| Dệt | 1–3 |
| Ném còn | ← → hoặc A D, Space hoặc Enter |
| Chằng hàng | ← → hoặc A D để dời, ↑ hoặc W để xoay, Space hoặc Enter để đặt |
| Khèn | D F J K, hoặc ← ↓ ↑ →, hoặc 1–4 |
| Đánh yến | A S D, hoặc ← ↓ →, hoặc 1–3 |
| Lùa dê | giữ ← → hoặc A D, Space hoặc H |
| Chèo thuyền | giữ ← → hoặc A D |
| Mọi trò | Esc bỏ qua, Tab đi vòng nút |

### 6e. Chỉ cho người làm game

`?fly=1`: Space dừng / tiếp tục, + hoặc = nhanh hơn, − chậm hơn.

**Không có** phím hay nút cho tay cầm chơi game, rung, toàn màn hình. **Không có nút ga, phanh, lái trên màn cảm ứng.** Trên điện thoại cách duy nhất để xe chạy là nút 🛵 “Tự lái”: nút này nằm trong ☰ và mặc định không ghim ra ngoài. Ở độ khó “Thật” không có tự lái, nên trên điện thoại xe **không thể di chuyển** (suy ra từ mã `ride/input.ts` và `hud/hud-prefs.ts`).

---

## 7. Dữ liệu game đưa ra màn hình mỗi 0,1 giây (`GameSnapshot`, `state/game-store.ts`)

| Dữ liệu | Hiện ở đâu | Khoảng giá trị |
| --- | --- | --- |
| `speedKmh` | số to trong đồng hồ | 0 đến khoảng 60 / 70 / 80 tuỳ xe |
| `km` | dòng km dưới đồng hồ | 0.00–165.63, tính theo **đoạn đường đang đi** |
| `dir` (đi xuôi hay ngược) | không hiện; chỉ dùng tính số mét tới nơi sắp tới | 1 hoặc −1 |
| `sim.fuelL` | vòng ⛽ | 0–4 lít |
| `sim.stamina` | vòng ⚡ | 0–100 |
| `sim.satiety` | vòng 🍜 | 0–100 |
| `sim.hydration` | vòng 💧 | 0–100 |
| `sim.moneyVnd` | ví tiền | số nguyên đồng |
| `sim.clockMin`, `sim.startWeekday` | giờ, thứ, ngày / đêm | bắt đầu 07:00 thứ bảy; số ngày đã đi **không hiện** |
| `sim.injury` | thẻ chấn thương, vòng thể lực bị khoá một phần | không / chấn thương / nặng |
| `sim.faults` | chỉ một câu chung “Xe gặp sự cố! Hãy dừng kiểm tra nhé.”; **tên lỗi không hiện** | 0–4 lỗi |
| `sim.bike` (lốp, phanh, xích, nhớt: 0–100) | **không hiện khi lái** | |
| `limits.maxSpeedKmh` | dòng đỏ “Giới hạn … km/h” hoặc “Dắt xe … km/h” | 4, 10, 25, 45 hoặc không giới hạn |
| `limits.brakeMul` | **không hiện** (phanh yếu còn một nửa) | |
| `limits.steerShake` | không có chữ, chỉ thấy xe lắc | 0–1 |
| `limits.visionBlur` | lớp mờ tím viền màn | 0–1 |
| `weather` | dòng thời tiết | quang, mưa, sương, mưa và sương |
| `weatherStatus` | dòng nhỏ dưới thời tiết | tắt / đang tải / đã dùng / không lấy được |
| `upcomingPoi` | thẻ nơi sắp tới | 1 nơi hoặc không |
| `nearbyPoi`, `nearbyStop` | nút “Nhấn E để ghé” | 0–2 nút |
| `menu`, `event`, `backpack`, `preparing` | mở bảng tương ứng (thuộc phần kiểm kê khác) | |
| `autopilotOn` | chữ xanh “Tự lái · L”, nút 🛵 sáng xanh | |
| `autopilotNotice`, `autopilotOffReason`, `autopilotWaiting` | lời báo giữa trên | xem mục 8 |
| `questLog` | chỉ là số trên nút 📜 nếu đã ghim; **bước đang làm không hiện khi lái** | 0–3 việc |
| `questNotice` | thông báo nhiệm vụ | |
| `inventory`, `seed` | không hiện khi lái | |
| `difficultyId` | không hiện; chỉ làm ẩn dòng “L: Tự lái” ở Thật | |
| `recentEvents` (5 sự kiện gần nhất) | **không hiện** | |

Ngoài ra game còn biết nhưng không hiện khi lái: tổng quãng đường đã đi, tên xe, tên đường, độ dốc, độ cao, mùa, hướng nhìn, điểm dừng kế tiếp, khoảng cách tới nơi làm nhiệm vụ, mức thời gian còn lại của việc có hẹn giờ.

---

## 8. Bảng mã kết quả → chữ người chơi thấy

### 8a. Kết quả một hành động (lời báo dưới cùng, 3,5 giây)

| Kết quả | Chữ |
| --- | --- |
| Thành công chung | “Đã hoàn tất!” |
| Đổ xăng, gọi tiếp xăng xong | “Đã tiếp xăng!” |
| Ăn xong | “Ăn xong, lên đường thôi!” |
| Ngủ dậy | “Chào buổi sáng!” |
| Sửa xe xong | “Đã sửa xe!” |
| Nghỉ chân xong | “Đã nghỉ chân!” |
| Thiếu tiền | “Không đủ tiền.” |
| Bình đầy | “Bình xăng đã đầy.” |
| Xe không hỏng | “Xe không có lỗi cần sửa.” |
| Độ khó Thật bấm đi nhanh | “Độ khó Thật không cho phép đi nhanh.” |
| Xe đang hỏng | “Xe đang hỏng — sửa trước đã” |
| Thể lực bằng 0 | “Kiệt sức — nghỉ trước đã” |
| Đang chở hàng nhiệm vụ | “Bạn đang chở hàng nhiệm vụ. Giao hết hàng hoặc bỏ việc để đi nhanh.” |
| Không đủ xăng đi nhanh | “Không đủ xăng để đi tới điểm kế tiếp.” |
| Đi nhanh bị ngắt giữa chừng | “Chuyến đi bị gián đoạn, hãy kiểm tra xe và thể lực.” |
| Sai chỗ, sai lúc; riêng đi nhanh: đang đi ngược chiều, đang ở đường nhánh, hoặc đang đi đôi | “Không thể thực hiện tại đây.” |

### 8a-2. Kết quả hiện ngay bên trong hộp đang mở (không phải lời báo dưới cùng)

Các hộp này thuộc phần kiểm kê khác; ghi ở đây để đủ mọi câu mà phiên chơi có thể trả về.

| Hộp | Kết quả | Chữ |
| --- | --- | --- |
| Balo | dùng đồ xong | “Đã hoàn tất!” |
| Balo | dùng can xăng khi bình đầy | “Bình xăng đã đầy.” |
| Balo | dùng đồ sửa khi xe không có lỗi đó | “Xe không có lỗi cần sửa.” |
| Balo | hết đồ | “Không có đồ này trong balo.” |
| Balo | đồ thụ động | “Đồ này có tác dụng thụ động.” (đồ thụ động không có nút dùng, chỉ ghi “Tự động có tác dụng khi mang theo”, nên câu này gần như không gặp) |
| Thẻ sự kiện | thiếu đồ | lựa chọn mờ đi, ghi “Cần” + tên đồ |
| Thẻ sự kiện | thiếu tiền | lựa chọn mờ đi, ghi “Không đủ tiền.” |
| Nhận việc | nhận được | “Bạn đã nhận việc.” |
| Nhận việc | đang làm việc này | “Bạn đã nhận việc này. Hãy làm bước hiện tại.” |
| Nhận việc | đã làm xong | “Bạn đã xong việc này. Hãy tìm lời nhờ khác.” |
| Nhận việc | sai nơi | “Bạn cần tới nơi người nhờ để nhận việc.” |
| Nhận việc | sai mùa | “Việc này dành cho mùa khác. Bạn hãy tìm lời nhờ khác.” |
| Nhận việc | đã giữ 3 việc | “Bạn đang giữ đủ 3 việc. Hãy làm xong hoặc bỏ một việc.” |
| Nhận việc | balo thiếu chỗ | “Balo thiếu chỗ. Bạn hãy bớt đồ trong balo.” |
| Nhận việc | balo quá nặng | “Balo quá nặng. Bạn hãy bớt đồ trong balo.” |
| Nhận việc | yên xe hết chỗ chằng | “Xe thiếu chỗ chằng hàng. Bạn hãy giao bớt hàng hoặc đi một mình.” |
| Nhận việc | hàng trên xe quá nặng | “Hàng trên xe quá nặng. Bạn hãy giao bớt hàng trước.” |
| Nhận việc | lý do khác | “Chưa nhận được việc. Bạn hãy mở lại menu ở nơi người nhờ.” |

### 8b. Lý do tự lái tắt

| Lý do | Chữ |
| --- | --- |
| Tới điểm dừng lớn | “Đã tới {stop}. Bấm L để đi tiếp” (4 giây) |
| Ngã xe hoặc rơi vực | “Tự lái đã tắt: ngã xe” (4 giây) |
| Hết xăng | “Tự lái đã tắt: hết xăng” (4 giây) |
| Ra ngoài lề đường | “Tự lái đã tắt: ra ngoài đường” (4 giây) |
| Hết đường cụt | “Tự lái đã tắt: hết đường” (4 giây) |
| Bấm L ở độ khó Thật | “Tự lái không có ở độ khó Thật” (4 giây, chỉ hiện lần bấm đầu) |
| Người chơi bấm L | không có chữ |
| Bấm ga hoặc phanh | không có chữ |
| Mở ☰, balo, bản đồ, sổ, menu nơi ghé, thẻ sự kiện | không có chữ |
| Tới Mèo Vạc (mở hộp chọn xe khách) | không có chữ |
| Đang chiếu phim ngắn, chuyến đi kết thúc | không có chữ |

### 8c. Lời báo khẩn đang kéo dài (chỉ hiện một, theo thứ tự)

1. “Hết xăng rồi! Dắt xe đến điểm tiếp sức nhé.” (xăng bằng 0)
2. “Kiệt sức rồi! Dừng lại nghỉ một chút nhé.” (thể lực bằng 0)
3. “Xe gặp sự cố! Hãy dừng kiểm tra nhé.” (có ít nhất một lỗi)

Bảng báo ngã xe thay chỗ cả ba lời trên trong lúc đang ngã.

---

## 9. Cái gì làm game đứng lại

| Làm game đứng lại (xe về 0 km/h, giờ dừng, tự lái tắt lặng lẽ) | Không làm game đứng lại (xe vẫn chạy) |
| --- | --- |
| Menu ☰ và cài đặt | Khung chat |
| Bản đồ lớn | Bảng nhạc, khung YouTube |
| Sổ nhiệm vụ | Hộp “Nguồn dữ liệu” |
| Balo | Thông báo nhiệm vụ |
| Menu nơi ghé | Hộp hỏi “Xuống xe” khi đi đôi |
| Thẻ sự kiện | Nút và lời mời chụp chung, bảng thuê xe |
| Chọn xe khách ở Mèo Vạc | Kéo chuột ngắm cảnh |
| Trò chơi nhỏ | |
| Chế độ chụp ảnh | |
| Đoạn phim ngắn, ngã xe, cứu hộ | |
| Màn chuẩn bị, màn tổng kết | |

Khi đi nhóm chỉ xe của người đó đứng lại, bạn bè vẫn chạy. Đóng bảng xong xe đứng yên, phải tự ga lại (hoặc bấm L lại).

---

## 10. Từng thành phần trên màn lái

### 10.1 Đồng hồ tốc độ và km (`Speed`, `hud/Hud.tsx`)

- **Khi nào hiện / khi nào đóng:** luôn hiện khi khung lái hiện. Ẩn khi chụp ảnh, khi chiếu phim ngắn, khi chuyến đi kết thúc. Không có phím bật tắt.
- **Chữ thật:** đơn vị “km/h”, “km”. Tên cho máy đọc màn hình: “Tốc độ”. Khi tự lái bật có thêm dòng xanh “Tự lái · L” nằm giữa số tốc độ và dòng km.
- **Dữ liệu hiện ra:** tốc độ là số nguyên, từ 0 tới tốc độ tối đa của xe: Wave 110 khoảng 60, XR150 khoảng 70, Exciter 150 khoảng 80 km/h. Vòng cung đầy ở mốc 100 km/h, nên xe Wave không bao giờ vượt quá 60% vòng cung. Km có 2 chữ số lẻ, dấu chấm: “28.49 km”, “143.10 km”, “150.00 km”.
- **Việc người chơi làm được:** không có, chỉ để xem.
- **Trạng thái (4):** đứng yên (0), đang chạy, đang tự lái (thêm dòng xanh), có giới hạn (thêm dòng đỏ, xem 10.2). Chế độ bay của người làm game hiện “—” thay số tốc độ.
- **Ưu tiên:** số tốc độ là thứ nhìn nhiều nhất. Km là phụ.
- **Ràng buộc cho người thiết kế:** tốc độ tối đa 2 chữ số; km tối đa 6 ký tự (“165.63”). Km là **vị trí trên đoạn đường đang đi**, không phải tổng quãng đường: quay đầu thì số giảm dần, sang nhánh khác thì số nhảy về mốc của nhánh đó. Nếu thiết kế thanh hành trình thì phải ghi rõ đang ở đường nào.
- **Chỗ dở hiện nay:** thẻ to 176 px che góc dưới trái; không cho biết còn bao xa tới nơi kế tiếp hay tới Mèo Vạc; dấu chấm thập phân khác với dấu phẩy ở lời báo tụt lại.

### 10.2 Dòng giới hạn tốc độ và “Dắt xe” (`Speed`, lớp `.hud-limit`)

- **Khi nào hiện / khi nào đóng:** hiện suốt thời gian xe bị giới hạn tốc độ. Mất ngay khi hết nguyên nhân.
- **Chữ thật:** “Dắt xe” hoặc “Giới hạn”, rồi số, rồi “km/h”. Ví dụ thật: “Dắt xe 4 km/h”, “Giới hạn 45 km/h”.
- **Dữ liệu hiện ra:** 4 khi hết xăng (chữ “Dắt xe”) hoặc tuột xích (chữ “Giới hạn”); 10 khi thủng săm; 25 khi máy quá nóng hoặc chấn thương nặng; 45 khi chấn thương. Có nhiều nguyên nhân thì lấy số nhỏ nhất.
- **Việc người chơi làm được:** không có tại đây. Muốn hết giới hạn: đổ xăng, sửa xe, dùng túi cứu thương hoặc ngủ homestay.
- **Trạng thái (5):** không giới hạn (dòng không hiện), 4, 10, 25, 45.
- **Ưu tiên:** quan trọng. Đây là lời giải thích duy nhất vì sao xe chạy chậm.
- **Ràng buộc cho người thiết kế:** chỉ có một dòng dù có nhiều nguyên nhân; hiện cùng lúc với lời báo khẩn ở giữa trên và với thẻ chấn thương. Khi hiện, thẻ đồng hồ cao thêm và đẩy ví tiền xuống 25 px.
- **Chỗ dở hiện nay:** không nói nguyên nhân. Phanh yếu (còn một nửa lực) hoàn toàn không có chữ.

### 10.3 Vòng xăng (`ResourceGauge`, ⛽)

- **Khi nào hiện / khi nào đóng:** luôn hiện cùng đồng hồ tốc độ, góc trên trái của đồng hồ.
- **Chữ thật:** chỉ biểu tượng ⛽. Tên “Xăng” và số lít chỉ hiện trong chú giải nổi (10.6), ví dụ “Xăng 4.00 L”.
- **Dữ liệu hiện ra:** 0–4 lít, vòng đầy là 4 lít. Đầy bình đi được khoảng 148 km trên đường bằng ở 40 km/h (tính ra). Leo dốc, chở nặng, chạy nhanh thì hao hơn. Bắt đầu chuyến đi với 4,00 L.
- **Việc người chơi làm được:** đổ xăng ở cây xăng (25.000 đ mỗi lít), dùng can xăng trong balo (+1 L), hoặc gọi tiếp xăng khi đã về 0 (10.15).
- **Trạng thái (4):** đủ (từ 2 L, xanh `#78a78b`); vơi (1–2 L, vàng `#c79b39`); sắp hết (dưới 1 L, đỏ `#cd6658`, vòng nhấp nháy chu kỳ 1,8 giây); hết (0 L, vòng rỗng, chỉ còn một chấm đỏ, kèm lời báo ở 10.15). Ở Thư giãn xăng dừng ở 0,4 L: vòng đỏ nhấp nháy mãi nhưng không có gì xảy ra.
- **Ưu tiên:** cao nhất trong bốn vòng. Từ mức vàng trở xuống người chơi phải để ý.
- **Ràng buộc cho người thiết kế:** 24 cây xăng trên toàn bộ các đường, nên cần nhìn ra quãng đường còn đi được hơn là số lít. Máy đặt chế độ giảm chuyển động thì vòng không nhấp nháy.
- **Chỗ dở hiện nay:** không có số nếu không rê chuột; không có lời báo nào khi sắp hết, chỉ báo khi đã hết; mã có đánh dấu mức nguy hiểm dưới 0,6 L nhưng màn hình không khác gì mức dưới 1 L.

### 10.4 Vòng thể lực (`ResourceGauge`, ⚡)

- **Khi nào hiện / khi nào đóng:** luôn hiện, góc dưới trái của đồng hồ.
- **Chữ thật:** chỉ biểu tượng ⚡. Chú giải: “Thể lực” và “%”, ví dụ “Thể lực 99.9 %”.
- **Dữ liệu hiện ra:** 0–100. Đang lái giảm 6 mỗi giờ game (nhân theo độ khó, nhân thêm khi mưa không có áo mưa ×1,5, đêm ×1,25, đói ×1,5, khát ×1,5, mùa lạnh ×1,15 hoặc ×1,2). Nghỉ chân tăng 15 mỗi giờ game.
- **Việc người chơi làm được:** nghỉ ở điểm dừng (30 phút, không mất tiền), ngủ homestay, ăn lương khô (+5), dùng túi cứu thương (+15).
- **Trạng thái (6):** đủ (từ 50, xanh); vơi (30–50, vàng); sắp hết (dưới 30, đỏ nhấp nháy, tay lái bắt đầu lắc); mờ mắt (dưới 20, xem 10.17); hết (0, xem 10.16); bị khoá một phần (chấn thương: tối đa 70, nặng: tối đa 40, phần bị khoá tô xám `#8b7c69`).
- **Ưu tiên:** cao khi dưới 30, còn lại là phụ.
- **Ràng buộc cho người thiết kế:** cần vẽ được cả hai lớp: lượng còn lại và phần bị khoá vì chấn thương.
- **Chỗ dở hiện nay:** phần bị khoá chỉ là cung xám mảnh, không có chú thích; dễ tưởng là vòng chưa đầy.

### 10.5 Vòng độ no và vòng nước (`ResourceGauge`, 🍜 và 💧)

- **Khi nào hiện / khi nào đóng:** luôn hiện, bên phải đồng hồ (no ở trên, nước ở dưới).
- **Chữ thật:** chỉ biểu tượng 🍜, 💧. Chú giải: “Độ no”, “Nước”, đơn vị “%”.
- **Dữ liệu hiện ra:** 0–100, một chữ số lẻ. Bắt đầu ở 80. Mỗi giờ game no giảm 8, nước giảm 12 (nhân theo độ khó). Từ 80 về 0 mất khoảng 10 giờ game với no và gần 7 giờ game với nước ở Phượt thủ (tính ra).
- **Việc người chơi làm được:** ăn ở quán, uống trà, dùng nước (+40) hoặc lương khô (+25 no) trong balo.
- **Trạng thái (3 mỗi vòng):** đủ (từ 50, xanh); vơi (25–50, vàng); sắp hết (dưới 25, đỏ nhấp nháy). Về 0 cũng không có gì thêm.
- **Ưu tiên:** thấp. Hai chỉ số này giảm rất chậm, có thể thu nhỏ hoặc ẩn khi còn đủ.
- **Ràng buộc cho người thiết kế:** dưới 30 thì thể lực hao nhanh gấp rưỡi, nhưng game không nói điều đó ở đâu cả.
- **Chỗ dở hiện nay:** mốc đỏ (25) không trùng mốc bị phạt (30); biểu tượng 🍜 trùng với biểu tượng quán ăn; khung chat mở ra che mất hai vòng này.

### 10.6 Chú giải nổi của vòng chỉ số (lớp `.gauge-tooltip`)

- **Khi nào hiện / khi nào đóng:** rê chuột lên vòng, hoặc chọn vòng bằng Tab, hoặc chạm giữ 400 ms trên màn cảm ứng. Mất khi rời chuột, nhả tay.
- **Chữ thật:** tên + số đậm + đơn vị: “Xăng”, “Thể lực”, “Độ no”, “Nước”; “L”, “%”; “—” khi chưa có số.
- **Dữ liệu hiện ra:** xăng 2 chữ số lẻ (“4.00”), ba chỉ số kia 1 chữ số lẻ (“99.9”).
- **Việc người chơi làm được:** chỉ xem.
- **Trạng thái (2):** ẩn, hiện.
- **Ưu tiên:** phụ, nhưng hiện là nơi **duy nhất** có con số.
- **Ràng buộc cho người thiết kế:** mỗi lúc chỉ một chú giải; chữ dài nhất “Thể lực 100.0 %”.
- **Chỗ dở hiện nay:** người mới không biết phải rê chuột; chú giải đè lên thẻ đồng hồ và vòng bên cạnh (`t07-hud-out-of-fuel.png`).

### 10.7 Ví tiền (`Wallet`)

- **Khi nào hiện / khi nào đóng:** luôn hiện dưới đồng hồ; ẩn ở màn chuẩn bị.
- **Chữ thật:** “Ví tiền”, rồi dấu hai chấm và số tiền có dấu chấm ngăn nghìn và chữ “đ”: “Ví tiền: 1.700.000 đ”.
- **Dữ liệu hiện ra:** số nguyên đồng, xem mục 4. Thấp nhất “0 đ”. Không bao giờ âm.
- **Việc người chơi làm được:** không có tại đây.
- **Trạng thái (1):** chỉ một kiểu. Không đổi màu khi sắp hết tiền, không có hiệu ứng khi vừa trả hay vừa nhận.
- **Ưu tiên:** phụ khi đang chạy; quan trọng khi đứng cạnh nơi trả tiền hoặc khi hết xăng.
- **Ràng buộc cho người thiết kế:** 7 chữ số + dấu chấm + “ đ” (11 ký tự).
- **Chỗ dở hiện nay:** thanh ngang rộng 326 px chỉ để chứa một con số; bị đẩy xuống khi có dòng giới hạn hoặc thẻ chấn thương.

### 10.8 Thẻ chấn thương (`InjuryBadge`)

- **Khi nào hiện / khi nào đóng:** hiện khi có chấn thương, ngay sau cú ngã nặng hoặc rơi vực. Mất khi đã khỏi. Không có phím.
- **Chữ thật:** “Chấn thương” hoặc “Chấn thương nặng”; dòng nhỏ “Giảm thể lực tối đa và tốc độ. Dùng túi cứu thương hoặc ngủ homestay.”
- **Dữ liệu hiện ra:** hai mức. Mức 1: thể lực tối đa 70, tốc độ tối đa 45 km/h. Mức 2: thể lực tối đa 40, tốc độ tối đa 25 km/h. Hai con số này không ghi trong thẻ.
- **Việc người chơi làm được:** mở balo dùng túi cứu thương (đỡ một mức) hoặc ngủ một đêm homestay (đỡ một mức). Nặng thì phải làm hai lần.
- **Trạng thái (3):** khoẻ (không hiện), chấn thương, chấn thương nặng.
- **Ưu tiên:** cao. Ở độ khó Thật, đang “Chấn thương nặng” mà rơi vực lần nữa là hết chuyến.
- **Ràng buộc cho người thiết kế:** luôn đi kèm dòng “Giới hạn 45 km/h” hoặc “Giới hạn 25 km/h” và cung xám ở vòng thể lực. Chữ dòng nhỏ dài 69 ký tự.
- **Chỗ dở hiện nay:** nằm lẫn trong khung ví tiền, chữ đỏ nhỏ 12 px; làm khung dưới trái cao thêm gần 60 px; không có nút dùng túi cứu thương ngay.

### 10.9 Thẻ giờ, thứ, ngày đêm (`Clock`)

- **Khi nào hiện / khi nào đóng:** luôn hiện góc trên phải.
- **Chữ thật:** giờ dạng “07:00”; dòng dưới là thứ + “ · ” + ngày/đêm: “Chủ nhật”, “Thứ hai”, “Thứ ba”, “Thứ tư”, “Thứ năm”, “Thứ sáu”, “Thứ bảy”; “Ban ngày”, “Ban đêm”. Tên cho máy đọc: “Giờ hành trình”.
- **Dữ liệu hiện ra:** chuyến đi bắt đầu 07:00 thứ bảy (đi nhóm hoặc chạy thử có thể khác). Đêm tính từ 18:30 tới trước 05:30. Biểu tượng ☀ ban ngày, ☾ ban đêm.
- **Việc người chơi làm được:** không có.
- **Trạng thái (2):** ngày, đêm.
- **Ưu tiên:** phụ, trừ khi có việc hẹn giờ (chụp Dốc Thẩm Mã trước 8 giờ; hoàng hôn Mã Pí Lèng 17–18 giờ; cháo ấu tẩu 18–23 giờ).
- **Ràng buộc cho người thiết kế:** số giờ nhảy một phút mỗi 20 giây thật; ngủ homestay nhảy tới 06:00; ngã xe nhảy thêm 2, 5 hoặc 15 phút; cứu hộ nhảy 2 giờ 30 phút hoặc 4 giờ. Dòng dài nhất “Chủ nhật · Ban ngày”.
- **Chỗ dở hiện nay:** không biết đang là ngày thứ mấy của chuyến đi; không báo trước lúc trời tối.

### 10.10 Dòng thời tiết (`Clock`)

- **Khi nào hiện / khi nào đóng:** luôn hiện, dòng thứ ba trong thẻ giờ.
- **Chữ thật:** “☀️ Trời quang”, “🌧 Mưa”, “🌫 Sương mù”, “🌧 Mưa và sương mù” (chữ gốc: “Trời quang”, “Mưa”, “Sương mù”, “Mưa và sương mù”).
- **Dữ liệu hiện ra:** đổi theo từng khung 2 giờ game (40 phút thật). Khả năng mưa theo mùa từ 0,1 tới 0,5. Sương dày nhất quanh Mã Pí Lèng (trong 8 km), từ 5 tới 9 giờ sáng.
- **Việc người chơi làm được:** không có tại đây. Có áo mưa trong balo thì đỡ mệt khi mưa.
- **Trạng thái (4):** bốn loại thời tiết trên.
- **Ưu tiên:** phụ; cần nổi lên lúc thời tiết vừa đổi.
- **Ràng buộc cho người thiết kế:** ban đêm vẫn hiện “☀️ Trời quang”. Mưa kèm sương chỉ có biểu tượng mưa.
- **Chỗ dở hiện nay:** mặt trời lúc 21:00 (`t36-l3-night.png`); thời tiết đổi không có báo hiệu nào ngoài thẻ sự kiện (mỗi loại tối đa một lần mỗi chuyến).

### 10.11 Dòng trạng thái thời tiết thật (`Clock`)

- **Khi nào hiện / khi nào đóng:** chỉ khi người chơi chọn “Dùng thời tiết thật hôm nay ở Hà Giang” ở màn chuẩn bị. Khi đã hiện thì **ở lại cả chuyến**.
- **Chữ thật:** “Đang tải thời tiết…”, “Đã dùng thời tiết thật”, “Không lấy được thời tiết thật → dùng kịch bản ngẫu nhiên”.
- **Dữ liệu hiện ra:** không có số.
- **Việc người chơi làm được:** không có.
- **Trạng thái (4):** tắt (không hiện), đang tải, đã dùng, không lấy được.
- **Ưu tiên:** rất thấp; nên hiện vài giây rồi thôi.
- **Ràng buộc cho người thiết kế:** câu dài nhất 56 ký tự, làm thẻ giờ phình ra và đẩy nút chụp chung xuống 50 px.
- **Chỗ dở hiện nay:** không bao giờ tự tắt.

### 10.12 Mùa của chuyến đi — hiện KHÔNG có gì trên màn lái (không có component)

- **Khi nào hiện / khi nào đóng:** không bao giờ hiện khi lái. Chỉ chọn ở màn chuẩn bị.
- **Chữ thật (dùng ở màn chuẩn bị):** “Hoa đào, hoa mận” (“Tháng 1–3”), “Mùa nước đổ” (“Tháng 4–6”), “Hè lúa xanh” (“Tháng 7–8”), “Mùa lúa chín”, “Tam giác mạch”, “Hoa cải vàng”.
- **Dữ liệu hiện ra:** 6 mùa. Mùa đổi màu ruộng, giá ăn nghỉ, khả năng mưa, sương, độ lạnh, việc nhờ (việc hạt giống chỉ có ở mùa tam giác mạch).
- **Việc người chơi làm được:** không có.
- **Trạng thái (6):** sáu mùa, chỉ thấy qua cảnh 3D.
- **Ưu tiên:** thấp; có thể đặt cạnh thời tiết hoặc trong ☰.
- **Ràng buộc cho người thiết kế:** tên dài nhất “Hoa đào, hoa mận” (16 ký tự).
- **Chỗ dở hiện nay:** đang chơi không có cách nào xem lại mùa.

### 10.13 Tên game và bản đồ nhỏ (`MiniMap`, `hud/MiniMap.tsx`)

- **Khi nào hiện / khi nào đóng:** luôn hiện góc trên trái. Không bấm được. Muốn xem to thì phím N hoặc ☰.
- **Chữ thật:** tên game “Phượt Chibi” + ✿. Trên bản đồ: tên địa danh của bản đồ nền. Lúc chưa có bản đồ: “Bản đồ nhỏ” + “Chờ mở bản đồ”; lỗi: “Bản đồ nhỏ” + “Không tải được bản đồ”. Nút ⓘ ở góc bản đồ mở ghi nguồn “© OpenStreetMap contributors”.
- **Dữ liệu hiện ra:** hướng bắc lên trên, luôn đặt người chơi ở giữa, mức phóng 11 cố định: bề ngang ô bản đồ chỉ bằng khoảng 6 km ngoài đời, trên điện thoại khoảng 4 km (tính ra). Đường chính nét `#d9855b` dày 4; đường nhánh `#829581` dày 2; viền trắng 7. Chấm nơi ghé: cây xăng `#dda078`, quán ăn `#d6b861`, chỗ ngủ `#b8a2ce`, sửa xe `#80b5cf`. Điểm dừng lớn `#829581`, chỉ vẽ 9 điểm trên đường chính. Người chơi: chấm tròn 15 px `#b6533e` viền trắng. Bạn cùng nhóm: chấm 9 px màu áo của bạn. Việc nhờ: ★ nơi làm nhiệm vụ, ! có người nhờ việc.
- **Việc người chơi làm được:** chỉ bấm được nút ⓘ.
- **Trạng thái (3):** đang tải, sẵn sàng, lỗi (hỏng khi tải lần đầu, hoặc quá 20 giây). Đứt mạng giữa chừng thì nền trống nhưng đường vẽ vẫn còn (`t28-gauges-desktop.png`).
- **Ưu tiên:** vừa. Người chơi cần: tôi ở đâu, đường đi tiếp hướng nào, chỗ nhiệm vụ.
- **Ràng buộc cho người thiết kế:** bản đồ là ảnh động từ mạng, có thể trống. Có thể có tới 9 chấm bạn bè. Phải giữ ghi nguồn OpenStreetMap.
- **Chỗ dở hiện nay:** không chỉ hướng xe đang quay; “Cột cờ Lũng Cú” và “Du Già” không có chấm; dấu ! đè lên chấm người chơi lúc xuất phát; tên game chiếm chỗ mà không dùng làm gì.

### 10.14 Thẻ nơi sắp tới (`UpcomingPoi`)

- **Khi nào hiện / khi nào đóng:** khi có nơi ghé nhỏ (quán, cây xăng, chỗ ngủ, tiệm sửa) trong 300 m phía trước, cùng đoạn đường, theo chiều đang đi. Chỉ báo nơi **gần nhất**. Mất khi đã đi qua. Không có phím.
- **Chữ thật:** mẫu “{icon} {tên} · {n} m phía trước — chạy chậm để ghé” (chữ gốc: “m phía trước — chạy chậm để ghé”). Ví dụ thật: “🍜 Com Gia Dinh · 174 m phía trước — chạy chậm để ghé”, “🍜 Quán ăn · km 44.8 · 292 m phía trước — chạy chậm để ghé”.
- **Dữ liệu hiện ra:** biểu tượng loại (⛽ 🍜 🛏 🔧), tên, số mét đếm ngược từ 300 về 0, làm tròn lên.
- **Việc người chơi làm được:** không bấm được; chỉ là lời nhắc giảm tốc.
- **Trạng thái (2):** không có, có. Trong phố các nơi nối nhau nên thẻ gần như hiện liên tục và tên đổi liên tục.
- **Ưu tiên:** thấp với quán ăn, chỗ ngủ; cao với cây xăng khi gần hết xăng, tiệm sửa khi xe hỏng. Hiện nay game không phân biệt.
- **Ràng buộc cho người thiết kế:** tên dài tới 50 ký tự, cả câu tới khoảng 90 ký tự; tên quán không tên đã chứa dấu “ · ” nên dễ rối. Có thể hiện **cùng lúc** với nút “Nhấn E để ghé” của chính nơi đó (`offroad.png`: 30 m) hoặc của nơi khác.
- **Chỗ dở hiện nay:** chữ 13 px, câu dài, phải đọc khi đang chạy; trên điện thoại bị ép vào cột 134 px thành 4 dòng; vẫn hiện lúc đang ngã xe.

### 10.15 Hết xăng và nút “Gọi người tiếp xăng” (`Alerts`, `StopMenu`)

- **Khi nào hiện / khi nào đóng:** ngay khi xăng về đúng 0. Lời báo và nút cùng ở lại cho tới khi có xăng. Không có ở Thư giãn.
- **Chữ thật:** lời báo “⚠ Hết xăng rồi! Dắt xe đến điểm tiếp sức nhé.”; nút “Gọi người tiếp xăng (200.000 đ)” (chữ gốc: “Gọi người tiếp xăng”); kết quả “Đã tiếp xăng!” hoặc “Không đủ tiền.”; đồng hồ “Dắt xe 4 km/h”. Nếu đang tự lái: “Tự lái đã tắt: hết xăng”.
- **Dữ liệu hiện ra:** giá 200.000 đ, được thêm 1 L. Tốc độ tối đa còn 4 km/h.
- **Việc người chơi làm được:** (1) bấm nút gọi tiếp xăng: chỉ bấm chuột hoặc chạm, **không có phím**; (2) dắt xe 4 km/h tới cây xăng; (3) mở balo dùng can xăng (+1 L) nếu có. Thiếu tiền thì nút vẫn bấm được, chỉ báo “Không đủ tiền.”
- **Trạng thái (5):** hết xăng đủ tiền; hết xăng thiếu tiền (nút trông y hệt); vừa tiếp xong; người ngồi sau (chỉ thấy lời báo, không có nút); người đi bộ (không có nút).
- **Ưu tiên:** khẩn cấp nhất trong ba lời báo kéo dài.
- **Ràng buộc cho người thiết kế:** nút này nằm **dưới** tối đa hai nút “Nhấn E để ghé”, tức có lúc ba nút xếp chồng giữa màn (`t07-hud-out-of-fuel.png`). Nút không hiện khi game đứng lại vì balo, thẻ sự kiện, chụp ảnh, ngã, cứu hộ.
- **Chỗ dở hiện nay:** lời báo ở trên cùng, nút ở giữa, giới hạn ở góc dưới: ba chỗ cho một chuyện. Không cho biết cây xăng gần nhất cách bao xa.

### 10.16 Kiệt sức (`Alerts`)

- **Khi nào hiện / khi nào đóng:** khi thể lực bằng 0; mất khi thể lực trên 0. Bị lời báo hết xăng che nếu cả hai cùng xảy ra.
- **Chữ thật:** “⚠ Kiệt sức rồi! Dừng lại nghỉ một chút nhé.”
- **Dữ liệu hiện ra:** không có số.
- **Việc người chơi làm được:** ghé điểm dừng lớn bấm “Nghỉ chân · 30 phút”, ngủ homestay, dùng lương khô hoặc túi cứu thương. Xe **vẫn chạy bình thường**, không bị bắt dừng.
- **Trạng thái (2):** không, có. Đi đôi: người lái thấy thêm gợi ý ở 10.45.
- **Ưu tiên:** cao.
- **Ràng buộc cho người thiết kế:** lúc này màn hình đang mờ và tím viền ở mức nặng nhất (10.17), chữ phải đọc được trên nền mờ.
- **Chỗ dở hiện nay:** bảo “nghỉ” nhưng không chỉ nghỉ ở đâu; không có nút nghỉ tại chỗ.

### 10.17 Mệt: tay lái lắc và mắt mờ (`Vision`, `limits`)

- **Khi nào hiện / khi nào đóng:** tay lái tự lắc khi thể lực dưới 30, mạnh dần tới 0. Lớp mờ viền màn khi thể lực dưới 20, mờ dần tới 8 px. Hết khi thể lực lên lại.
- **Chữ thật:** không có chữ nào.
- **Dữ liệu hiện ra:** lớp phủ màu tím nhạt `#6b58733b`, trong suốt ở giữa, đậm ở rìa.
- **Việc người chơi làm được:** nghỉ, ăn, uống.
- **Trạng thái (3):** tỉnh, lắc tay lái (20–30), lắc và mờ (dưới 20).
- **Ưu tiên:** là cảnh báo sớm, nhưng hiện người chơi không hiểu vì sao xe lắc.
- **Ràng buộc cho người thiết kế:** lớp mờ nằm **dưới** các thẻ giao diện, thẻ vẫn rõ.
- **Chỗ dở hiện nay:** không có lời nào báo người chơi đang mệt cho tới khi về 0.

### 10.18 Đói và khát — hiện KHÔNG có lời báo nào (không có component)

- **Khi nào hiện / khi nào đóng:** không có. Chỉ vòng 🍜, 💧 đổi màu.
- **Chữ thật:** không có.
- **Dữ liệu hiện ra:** dưới 30 mỗi thứ làm thể lực hao nhanh ×1,5.
- **Việc người chơi làm được:** ăn, uống.
- **Trạng thái (0 trên màn):** game có mức phạt nhưng không nói.
- **Ưu tiên:** nên có một câu nhắc nhẹ, một lần.
- **Ràng buộc cho người thiết kế:** nếu thêm câu nhắc, phải tránh chồng với ba lời báo ở mục 8c.
- **Chỗ dở hiện nay:** người chơi thấy thể lực tụt nhanh mà không biết do đói.

### 10.19 Xe hỏng (`Alerts`)

- **Khi nào hiện / khi nào đóng:** khi xe có ít nhất một lỗi; ở lại cho tới khi sửa hết lỗi. Bị “Hết xăng” và “Kiệt sức” che. Không có ở Thư giãn.
- **Chữ thật:** “⚠ Xe gặp sự cố! Hãy dừng kiểm tra nhé.” Tên lỗi có trong game nhưng **không** hiện ở lời báo này: “Săm xe bị thủng”, “Phanh nóng lên”, “Xích xe tuột”, “Động cơ quá nóng”.
- **Dữ liệu hiện ra:** không cho biết lỗi gì. Hậu quả thật: thủng săm chạy tối đa 10 km/h; tuột xích 4 km/h; máy nóng 25 km/h; phanh nóng còn nửa lực phanh.
- **Việc người chơi làm được:** ghé tiệm sửa xe (E) trả tiền theo mục 4; hoặc xử lý trong thẻ sự kiện hỏng xe; hoặc dùng đồ sửa trong balo.
- **Trạng thái (4 lỗi):** có thể có nhiều lỗi cùng lúc, tối đa 4.
- **Ưu tiên:** cao, vì đổi hẳn cách xe chạy.
- **Ràng buộc cho người thiết kế:** thẻ sự kiện mô tả lỗi chỉ mở **một lần cho mỗi loại lỗi trong cả chuyến**. Lần hai trở đi chỉ còn câu chung này, nên màn lái là nơi duy nhất nói được lỗi gì.
- **Chỗ dở hiện nay:** “dừng kiểm tra” nhưng dừng lại cũng không có gì để kiểm tra; không chỉ tiệm sửa gần nhất.

### 10.20 Ngã xe: bảng báo 3 mức (`Alerts`, `activeCrash`)

- **Khi nào hiện / khi nào đóng:** ngay khi đâm hoặc đổ xe; tự mất khi dựng xe xong: 3 giây (nhẹ), 4 giây (trầy), 6 giây (nặng). Không có nút bỏ qua.
- **Chữ thật:** dòng 1 (nếu có thứ bị đâm): “Đâm vào cây!”, “Đâm vào nhà!”, “Đâm vào núi đá!”, “Lao vào ruộng bậc thang!”, “Lao vào ruộng ngô!”, “Va vào xe!”. Dòng 2: “Ngã nhẹ, dựng xe dậy…”, “Ngã trầy xước, xe bị móp…”, “Ngã nặng! Bạn bị chấn thương.” Dòng 3 nhỏ (nếu hỏng thêm): “Săm xe bị thủng”, “Phanh nóng lên”, “Xích xe tuột”.
- **Dữ liệu hiện ra:** theo tốc độ lúc va: dưới 15 km/h nhẹ (mất 2 phút game, mòn xe 3); 15–35 trầy (5 phút, thể lực −10, mòn 10, 35% hỏng thêm ở Phượt thủ, 70% ở Thật); trên 35 nặng (15 phút, thể lực −20, mòn 25, chắc chắn hỏng thêm một thứ, thêm một mức chấn thương). Dưới 8 km/h chỉ trượt, không ngã. Các số này **không hiện**.
- **Việc người chơi làm được:** chỉ chờ. Vẫn bấm được ☰ và 🎵.
- **Trạng thái (3 mức × 6 vật đâm hoặc không có, × có hoặc không có lỗi):** câu “Lao vào ruộng ngô!” có trong chữ nhưng **không bao giờ hiện**: ruộng ngô không phải vật cứng (`shared/ride/obstacles.ts:19`, `:116`), xe chạy vào chỉ bị chậm còn 12 km/h. Đâm lan can hoặc đổ xe trên dốc đứng không có dòng 1.
- **Ưu tiên:** chiếm hết chú ý trong 3–6 giây.
- **Ràng buộc cho người thiết kế:** tối đa 3 dòng; có thể đi cùng lời “Tự lái đã tắt: ngã xe” xếp ngay phía trên. Ngã khi đang chở hàng nhiệm vụ làm giảm nửa tiền thưởng, không báo lúc ngã.
- **Chỗ dở hiện nay:** bảng nhỏ ở mép trên trong khi mắt nhìn giữa màn; không tóm tắt mất gì.

### 10.21 Ngã xe: màn tối và dựng xe dậy (lớp `.crash-shade`, `ride/crash-animation.ts`)

- **Khi nào hiện / khi nào đóng:** suốt 3, 4 hoặc 6 giây ngã.
- **Chữ thật:** không có thêm chữ.
- **Dữ liệu hiện ra:** lớp tối `#181b30`, đậm nhất 0,58 ở mức nặng. Người văng khỏi xe, xe đổ, rồi đứng dậy.
- **Việc người chơi làm được:** không gì. 🎒 📣 👋 mờ đi; 📸 **biến mất** làm hàng nút xô lại; nút “Nhấn E để ghé”, bảng đi đôi bị gỡ.
- **Trạng thái (3):** theo ba mức.
- **Ưu tiên:** nền cho 10.20.
- **Ràng buộc cho người thiết kế:** lớp tối nằm dưới mọi thẻ giao diện, nên thẻ kem sáng rực trên nền tối (`crash-hud.png`). Thẻ nơi sắp tới vẫn hiện.
- **Chỗ dở hiện nay:** không có thanh cho biết còn bao lâu nữa thì đi tiếp được.

### 10.22 Cảnh báo “Vực sâu!” (lớp `.cliff-warning`)

- **Khi nào hiện / khi nào đóng:** khi xe đang ở ngoài lề đường và mép vực còn cách từ 5 m trở lại; camera rung nhẹ. Mất khi lùi xa mép. Không hiện khi game đứng lại.
- **Chữ thật:** “Vực sâu!”
- **Dữ liệu hiện ra:** không có số, không chỉ hướng mép vực.
- **Việc người chơi làm được:** phanh, lái về đường.
- **Trạng thái (2):** không, có. Ở Thư giãn chữ vẫn hiện nhưng có tường vô hình nên không rơi được.
- **Ưu tiên:** cao nhất trong mọi thứ trên màn; người chơi chỉ có một hai giây.
- **Ràng buộc cho người thiết kế:** chữ 22 px đậm, vị trí 24% chiều cao, giữa màn. Màn cao 720 px thì chạm thẻ nơi sắp tới (tính ra: thẻ kết thúc ở khoảng 182, cảnh báo bắt đầu ở 173).
- **Chỗ dở hiện nay:** hộp chữ tĩnh giống mọi hộp khác, không gợi nguy hiểm.

### 10.23 Rơi vực và cứu hộ (`RescueOverlay`, phim `keo-xe`)

- **Khi nào hiện / khi nào đóng:** khi rơi khỏi mép vực (Phượt thủ, Thật). Chiếu phim kéo xe 5 giây (3,5 + 1,5), bỏ qua bằng Space hoặc Esc. Nếu máy không có phim thì hiện màn tối kín 4 giây.
- **Chữ thật:** “Bà con bản đã kéo xe lên giúp bạn.”; “Thời gian đã mất: {time}” (“2 giờ 30 phút” hoặc “4 giờ 0 phút”); “Đã trả: {money}” (“Đã trả: 400.000 đ”); “Bạn bị chấn thương nặng.”; phụ đề phim “Một, hai, nào! Cùng đẩy xe lên nhé!”, “Lên tới rồi! Cảm ơn cả nhà!”; nút “Bỏ qua” + “Space / Esc”. Mất mạng tải địa hình trong lúc này: “Không tải được dữ liệu — hãy tải lại trang”.
- **Dữ liệu hiện ra:** thời gian mất, tiền trả (thiếu tiền thì trả hết phần còn lại, có thể là “0 đ”), chấn thương nặng. Không hiện: bốn bộ phận xe mòn thêm 50 (nhân theo độ khó), thể lực còn tối đa 40.
- **Việc người chơi làm được:** chỉ bỏ qua phim.
- **Trạng thái (4):** có phim (bảng nhỏ góc trên trái, `cliff-rescue.png`); không phim (che kín màn); lỗi tải; rơi lần hai ở Thật (xem 10.24).
- **Ưu tiên:** màn riêng, người chơi cần hiểu mình vừa mất gì.
- **Ràng buộc cho người thiết kế:** phim có hai dải đen trên dưới; phụ đề giữa dưới; nút bỏ qua góc dưới phải. Xong thì xe ở trên đường, chạy tiếp được ngay với giới hạn 25 km/h.
- **Chỗ dở hiện nay:** 5 giây không đủ đọc 4 dòng nếu vừa đọc phụ đề; bấm bỏ qua là mất luôn bảng thông tin.

### 10.24 Chuyến đi dừng lại vì rơi vực lần hai (`TripSummary`)

- **Khi nào hiện / khi nào đóng:** độ khó Thật, đang chấn thương nặng mà rơi vực. Hiện bảng tổng kết sau phim kéo xe.
- **Chữ thật:** “Chuyến đi dừng lại”; “Bạn bị thương nặng sau lần rơi vực thứ hai.”
- **Dữ liệu hiện ra:** bảng tổng kết chuyến đi (thuộc phần kiểm kê khác).
- **Việc người chơi làm được:** nút đi chuyến mới trong bảng tổng kết.
- **Trạng thái (1).**
- **Ưu tiên:** kết thúc chuyến, che toàn màn.
- **Ràng buộc cho người thiết kế:** phim kéo xe vẫn chiếu trước đó với câu “Đã trả: 0 đ” nghe rất lạ khi chuyến đi đã hết.
- **Chỗ dở hiện nay:** không cảnh báo trước rằng lần rơi tới sẽ hết chuyến.

### 10.25 Chạy ngoài đường — hiện KHÔNG có chữ (không có component)

- **Khi nào hiện / khi nào đóng:** ra khỏi mặt đường quá 1,5 m lề. Được đi xa tối đa 50 m.
- **Chữ thật:** không có. Chỉ khi đang tự lái: “Tự lái đã tắt: ra ngoài đường”.
- **Dữ liệu hiện ra:** tốc độ bị ghìm ở 25 km/h; trong ruộng ngô còn 12 km/h; leo dốc đất trên 15° thì chậm dần (khoảng 7 km/h ở dốc 20°, tính ra); gặp dốc đất trên 35° thì ngã xe (từ 8 km/h trở lên) hoặc đứng lại. Không có dòng giới hạn nào giải thích.
- **Việc người chơi làm được:** lái về đường; vẫn ghé quán được nếu ở gần.
- **Trạng thái (4 trong mã, 0 trên màn):** trên đường, trên lề, ngoài đồng, trong ruộng ngô.
- **Ưu tiên:** vừa.
- **Ràng buộc cho người thiết kế:** dễ xảy ra cùng cảnh báo vực và cú đâm cây, đá.
- **Chỗ dở hiện nay:** xe chậm lại mà không hiểu vì sao; không có mũi tên chỉ về đường.

### 10.26 Lời nhắc bụi rậm (lớp `.brush-hint`)

- **Khi nào hiện / khi nào đóng:** khi ở trong 10 m cuối của vùng được đi ngoài đường (cách lề từ 40 tới 50 m). Mất khi quay vào.
- **Chữ thật:** “Bụi rậm dày quá, quay lại đường thôi!”
- **Dữ liệu hiện ra:** không có.
- **Việc người chơi làm được:** quay lại. Càng vào sâu xe càng bị ghìm chậm, tới 50 m thì đứng hẳn.
- **Trạng thái (2):** không, có. Vẫn hiện cả khi khung lái bị ẩn (chụp ảnh), vì nằm ngoài khung.
- **Ưu tiên:** vừa.
- **Ràng buộc cho người thiết kế:** dưới 90 px giữa màn; bị thông báo nhiệm vụ đè lên nếu có cùng lúc.
- **Chỗ dở hiện nay:** không chỉ hướng về đường (`t07-hud-out-of-fuel.png`).

### 10.27 Rẽ ở ngã ba — hiện KHÔNG có gì trên giao diện (không có component)

- **Khi nào hiện / khi nào đóng:** không có. Xe rẽ theo hướng đầu xe khi tới ngã ba.
- **Chữ thật:** không có.
- **Dữ liệu hiện ra:** các ngã ba trên đường chính: km 0,8 (đường vòng về theo QL34), km 128,5 (Sà Phìn đi Lũng Cú), km 140,6 (Đồng Văn, Ma Lé đi Lũng Cú), km 165,6 (Mèo Vạc). Thêm ngã ba Lũng Cú trên nhánh.
- **Việc người chơi làm được:** lái vào nhánh muốn đi. Tự lái luôn giữ đoạn đường đang đi, không tự rẽ vào nhánh.
- **Trạng thái (0 trên màn).**
- **Ưu tiên:** nên cao: rẽ nhầm vào nhánh Lũng Cú là thêm hàng chục km.
- **Ràng buộc cho người thiết kế:** tên đường dài tới 45 ký tự (mục 5), cần tên ngắn cho bảng chỉ đường. Có thẻ sự kiện “Phân vân ở ngã rẽ” nhưng đó là sự kiện ngẫu nhiên, không gắn với ngã ba thật.
- **Chỗ dở hiện nay:** không có biển chỉ đường, không báo trước, rẽ xong chỉ biết qua số km nhảy và bản đồ nhỏ.

### 10.28 Đường cụt và quay đầu — hiện KHÔNG có chữ (không có component)

- **Khi nào hiện / khi nào đóng:** cuối đường nhánh Cột cờ Lũng Cú (16,27 km) và đầu đường chính khi đi ngược về.
- **Chữ thật:** không có; đang tự lái thì “Tự lái đã tắt: hết đường”.
- **Dữ liệu hiện ra:** không có.
- **Việc người chơi làm được:** dừng hẳn, giữ A hoặc D để xe xoay tại chỗ, rồi chạy ngược lại. Mẹo này chỉ nằm trong phím “A/D lái”, không ở đâu giải thích.
- **Trạng thái (0 trên màn).**
- **Ưu tiên:** vừa.
- **Ràng buộc cho người thiết kế:** điểm dừng “Cột cờ Lũng Cú” nằm gần cuối đường cụt nên thường đi cùng nút “Nhấn E để ghé Cột cờ Lũng Cú”.
- **Chỗ dở hiện nay:** xe tự đứng lại, người chơi tưởng game lỗi.

### 10.29 Tự lái: đang bật (`Speed`, `ride/sim-session.ts`)

- **Khi nào hiện / khi nào đóng:** bấm L, hoặc 🛵 trong ☰, hoặc nút ghim 🛵. Tắt khi: bấm L lần nữa, bấm ga hoặc phanh, tới điểm dừng lớn, hết xăng, ngã, ra khỏi lề, hết đường, hoặc mở bất kỳ bảng nào làm game đứng lại.
- **Chữ thật:** “Tự lái · L” (chữ xanh lá trong đồng hồ tốc độ); dòng cuối màn “L: Tự lái”; nút ghim “Tự lái”.
- **Dữ liệu hiện ra:** chạy tối đa 45 km/h, tự giảm ở cua.
- **Việc người chơi làm được:** A, D (hoặc ← →) đổi làn mà không tắt tự lái. H, V, Z, C, E vẫn dùng được.
- **Trạng thái (5):** tắt; bật; đang chờ (10.31); vừa tắt có lý do (10.32); không có ở Thật. Người ngồi sau và người đi bộ không có nút này.
- **Ưu tiên:** vừa. Trên điện thoại là **cách duy nhất** để xe chạy.
- **Ràng buộc cho người thiết kế:** nút ghim lúc bật có nền xanh `#dceacb`. Dòng chữ trong đồng hồ làm thẻ cao thêm.
- **Chỗ dở hiện nay:** trạng thái quan trọng này chỉ là một dòng chữ nhỏ 12 px; mở ☰ hay balo xong thì tự lái đã tắt mà không ai báo.

### 10.30 Tự lái: đã tới điểm dừng (`AutopilotNotice`)

- **Khi nào hiện / khi nào đóng:** khi tự lái dừng xe ở một trong các điểm dừng lớn. Lời báo ở lại 4 giây rồi mất.
- **Chữ thật:** “Đã tới {stop}. Bấm L để đi tiếp”, ví dụ “Đã tới Dốc Bắc Sum. Bấm L để đi tiếp”.
- **Dữ liệu hiện ra:** tên điểm dừng (mục 5).
- **Việc người chơi làm được:** L để đi tiếp; E để ghé; bấm ga để tự lái tay.
- **Trạng thái (2):** 4 giây đầu có chữ; sau đó xe **vẫn bị giữ phanh** mà không còn chữ nào giải thích.
- **Ưu tiên:** cao trong 4 giây, và cần dấu nhắc còn lại sau đó.
- **Ràng buộc cho người thiết kế:** gần như luôn đi cùng nút “Nhấn E để ghé {tên}” ở giữa màn (`autopilot-arrived.png`). Riêng Mèo Vạc thì mở hộp chọn xe khách thay cho lời này.
- **Chỗ dở hiện nay:** người rời mắt vài giây quay lại sẽ thấy xe đứng im không rõ lý do.

### 10.31 Tự lái: đang chờ (`AutopilotNotice`, `autopilot-waiting`)

- **Khi nào hiện / khi nào đóng:** khi tự lái bị chặn và tốc độ dưới khoảng 14 km/h. Khác các lời báo khác: **ở lại cho tới khi đường thông**. Cũng hiện khi đang ngồi xe ôm.
- **Chữ thật:** “Đang chờ đàn vật qua đường” hoặc “Đang chờ xe phía trước”.
- **Dữ liệu hiện ra:** không có số, không nói chờ bao lâu.
- **Việc người chơi làm được:** bấm H để đàn dê, trâu đi nhanh gấp 1,8 trong 3 giây; hoặc tắt tự lái và lái vòng.
- **Trạng thái (2):** đàn vật, xe phía trước.
- **Ưu tiên:** vừa; phải có để người chơi không tưởng game đứng.
- **Ràng buộc cho người thiết kế:** bị lời báo 4 giây khác che tạm. Có thể đứng cùng lời báo khẩn (hết xăng, kiệt sức, xe hỏng) ngay bên dưới.
- **Chỗ dở hiện nay:** không gợi ý bấm còi.

### 10.32 Tự lái: đã tắt hoặc không có (`AutopilotNotice`)

- **Khi nào hiện / khi nào đóng:** hiện 4 giây rồi mất.
- **Chữ thật:** “Tự lái đã tắt: {reason}” với “ngã xe”, “hết xăng”, “ra ngoài đường”, “hết đường”; ở độ khó Thật: “Tự lái không có ở độ khó Thật”.
- **Dữ liệu hiện ra:** không có.
- **Việc người chơi làm được:** bấm L bật lại khi đã hết nguyên nhân.
- **Trạng thái (5):** bốn lý do + không có ở Thật. Bảy lý do khác im lặng (mục 8b).
- **Ưu tiên:** vừa.
- **Ràng buộc cho người thiết kế:** câu không có ở Thật chỉ hiện lần bấm đầu tiên; bấm lần sau không có phản hồi gì, trong khi nút 🛵 vẫn sáng như bấm được.
- **Chỗ dở hiện nay:** “ngã xe” là điều hiển nhiên, lại xếp chồng với bảng báo ngã.

### 10.33 Chọn về bằng xe khách hay đi tiếp (`BusChoice`)

- **Khi nào hiện / khi nào đóng:** khi tới Mèo Vạc (cuối đường chính), bằng tay hoặc tự lái. Chỉ đóng khi đã chọn. Chọn đi tiếp rồi thì không hỏi lại, trừ khi chạy ngược ra xa hơn 200 m rồi quay lại.
- **Chữ thật:** 🚌; “Tới Mèo Vạc rồi!”; “Nghỉ chân tại Mèo Vạc: về bằng xe khách hoặc đi tiếp vòng Du Già khoảng {km} km.”; nút “Về bằng xe khách (kết thúc chuyến)”; nút “Đi tiếp vòng Du Già về Hà Giang (~{km} km)”; dòng phím “Phím 1 / 2 để chọn · Tab để chuyển · Enter xác nhận · Esc để chờ thêm”.
- **Dữ liệu hiện ra:** {km} luôn là 137.
- **Việc người chơi làm được:** 1 hoặc nút đầu: kết thúc chuyến, mở tổng kết. 2 hoặc nút sau: chạy tiếp vòng về Hà Giang.
- **Trạng thái (1):** một mình hay nhóm đều như nhau; mỗi người tự chọn.
- **Ưu tiên:** che màn, là khoảnh khắc tới đích của chuyến đi.
- **Ràng buộc cho người thiết kế:** game đứng lại, hàng nút ghim phía sau vẫn vẽ nhưng bị phủ mờ.
- **Chỗ dở hiện nay:** “Esc để chờ thêm” là **sai**: Esc không làm gì. Không nhắc còn bao nhiêu tiền, xăng, mấy giờ để quyết định.

### 10.34 Đi nhanh (`StopMenu`, trong menu của điểm dừng lớn)

- **Khi nào hiện / khi nào đóng:** chỉ có nút trong menu điểm dừng lớn (E), khi đường chính còn điểm dừng phía trước. Trên màn lái chỉ thấy kết quả.
- **Chữ thật:** nút “Đi nhanh tới {tên}” (chữ gốc “Đi nhanh tới”); lời báo dưới cùng 3,5 giây: “Đã hoàn tất!”, “Không đủ xăng để đi tới điểm kế tiếp.”, “Chuyến đi bị gián đoạn, hãy kiểm tra xe và thể lực.”, “Không thể thực hiện tại đây.”
- **Dữ liệu hiện ra:** tên điểm kế tiếp. Không ghi trước sẽ mất bao nhiêu giờ, bao nhiêu xăng.
- **Việc người chơi làm được:** bấm nút (không có phím). Game tính chuyến đi ở 40 km/h rồi trừ xăng, thể lực, giờ như chạy thật.
- **Trạng thái (6):** được; bị khoá vì độ khó Thật, xe hỏng, kiệt sức, chở hàng nhiệm vụ (câu giải thích ở mục 8a); kết quả bị ngắt giữa đường.
- **Ưu tiên:** phụ trên màn lái.
- **Ràng buộc cho người thiết kế:** khi xong, xe nhảy sang chỗ khác ngay: không có cảnh chuyển, giờ và xăng nhảy theo.
- **Chỗ dở hiện nay:** “Đã hoàn tất!” không nói đã tới đâu, mất bao lâu; đi ngược chiều hoặc ở đường nhánh thì nút vẫn sáng nhưng chỉ báo “Không thể thực hiện tại đây.”

### 10.35 Ban đêm (`SkyWeather`, cảnh 3D)

- **Khi nào hiện / khi nào đóng:** 18:30 tới trước 05:30.
- **Chữ thật:** “Ban đêm” và ☾ trong thẻ giờ.
- **Dữ liệu hiện ra:** trời sao, đèn pha xe chiếu sáng phía trước, xe ngược chiều có đèn. Thể lực hao thêm ×1,25 (không ghi ở đâu).
- **Việc người chơi làm được:** ngủ homestay nhảy tới 06:00.
- **Trạng thái (2):** chạng vạng là do cảnh trời, giao diện chỉ có ngày và đêm.
- **Ưu tiên:** ảnh hưởng độ đọc của giao diện.
- **Ràng buộc cho người thiết kế:** giao diện **không đổi màu** ban đêm; thẻ kem sáng trên trời đen rất chói (`t36-l3-night.png`). Cần thiết kế thử trên cả nền tối.
- **Chỗ dở hiện nay:** chói mắt; tên game chữ nâu trên trời đen gần như không đọc được.

### 10.36 Mưa (`SkyWeather`, cảnh 3D)

- **Khi nào hiện / khi nào đóng:** theo khung 2 giờ game.
- **Chữ thật:** “Mưa” hoặc “Mưa và sương mù” trong thẻ giờ. Lần đầu mỗi chuyến có thể mở thẻ sự kiện “Mưa bắt đầu rơi”.
- **Dữ liệu hiện ra:** 2.500 giọt mưa trắng trong cảnh, tầm nhìn còn 900 m. Không có áo mưa thì thể lực hao ×1,5.
- **Việc người chơi làm được:** không có tại màn lái.
- **Trạng thái (2):** có áo mưa hay không, màn lái không cho biết.
- **Ưu tiên:** phụ.
- **Ràng buộc cho người thiết kế:** vệt mưa trắng chạy sau các thẻ; chữ không nằm trong thẻ sẽ khó đọc.
- **Chỗ dở hiện nay:** không nhắc mặc áo mưa.

### 10.37 Sương mù (`SkyWeather`, cảnh 3D)

- **Khi nào hiện / khi nào đóng:** theo khung 2 giờ game, chủ yếu quanh Mã Pí Lèng buổi sáng.
- **Chữ thật:** “Sương mù”. Lần đầu mỗi chuyến có thể mở thẻ sự kiện “Sương phủ Mã Pí Lèng”.
- **Dữ liệu hiện ra:** tầm nhìn còn 260 m (trời quang 1.500 m). Nền cảnh gần như xám trắng một màu.
- **Việc người chơi làm được:** không có tại màn lái.
- **Trạng thái (2):** có, không.
- **Ưu tiên:** phụ.
- **Ràng buộc cho người thiết kế:** thẻ kem trên nền xám trắng rất ít tương phản (`t11-fog-mapileng.png`), viền và bóng phải đủ rõ. Biển báo và chướng ngại ngoài 260 m không thấy.
- **Chỗ dở hiện nay:** không gợi ý đi chậm.

### 10.38 Hàng nút ghim (`.hud-pinbar`, `HudPin`, `hud/hud-prefs.ts`)

- **Khi nào hiện / khi nào đóng:** luôn hiện khi lái; ẩn ở màn chuẩn bị, chụp ảnh, phim ngắn, trò chơi nhỏ.
- **Chữ thật:** chỉ biểu tượng và chữ phím nhỏ ở góc. Tên khi rê chuột: “🎒 Balo (B)”, “📸 Chụp ảnh (P)”, “🎵 Nhạc (M)”, “💬 Chat nhóm (Enter)”, “🛵 Tự lái (L)”, “🗺️ Bản đồ (N)”, “📜 Sổ nhiệm vụ (J)” (mẫu “{icon} {tên} ({phím})”); ☰ “Menu hành trình”; 📣 “Bóp còi (H)”; 👋 “Vẫy tay (V)”.
- **Dữ liệu hiện ra:** số nhỏ màu đỏ `#a45138`: tin chat chưa đọc (trên 💬, hoặc trên ☰ nếu 💬 không ghim); số việc đang làm trên 📜 (1–3).
- **Việc người chơi làm được:** bấm để mở. Thứ tự trên màn: ☰, 🎒, 📣, 👋, rồi các nút ghim theo thứ tự 🗺️ 📸 🎵 🛵, rồi 💬, cuối cùng 📜. ☰, 📣, 👋 luôn có, không gỡ được. Mặc định ghim: 🎒 📸 🎵 💬.
- **Trạng thái (5 mỗi nút):** thường; rê chuột; đang bật (chỉ 🛵, nền xanh); bị khoá (mờ); có số. Khi game đứng lại: 🎒 mờ, 🗺️ 🛵 📜 mờ, 📣 👋 mờ, còn 📸 thì **biến mất** làm cả hàng dịch chỗ. ☰ và 🎵 luôn bấm được.
- **Ưu tiên:** phụ khi chạy.
- **Ràng buộc cho người thiết kế:** ít nhất 3 nút (☰ 📣 👋), nhiều nhất **10 nút** khi đi nhóm và ghim hết. Mỗi nút tối thiểu 44 px cho ngón tay. Khi khung YouTube mở, hàng nút dời sang trái 254 px. Lựa chọn ghim nhớ trong máy.
- **Chỗ dở hiện nay:** toàn emoji khác kiểu nhau; 6–7 nút cùng cỡ, không có nhóm chính và phụ; trên điện thoại xếp 3 hàng, che gần nửa phần trời.

### 10.39 Tên nổi của nút ghim (lớp `.hud-pin-tooltip`)

- **Khi nào hiện / khi nào đóng:** rê chuột hoặc chọn bằng Tab.
- **Chữ thật:** như 10.38.
- **Dữ liệu hiện ra:** biểu tượng, tên, phím.
- **Việc người chơi làm được:** chỉ xem.
- **Trạng thái (2):** ẩn, hiện.
- **Ưu tiên:** phụ.
- **Ràng buộc cho người thiết kế:** hộp nâu đậm chữ kem 12 px, nằm phía trên nút.
- **Chỗ dở hiện nay:** các nút ghim (🎒 📸 🎵 💬 🛵 🗺️ 📜) hiện **hai** hộp tên chồng nhau vì trình duyệt cũng tự hiện tên; riêng ☰ 📣 👋 chỉ có hộp của trình duyệt, hiện chậm và kiểu khác.

### 10.40 Nút còi và nút vẫy tay (`HornButton`, `WaveButton`, `SignalButton`)

- **Khi nào hiện / khi nào đóng:** luôn có trong hàng nút.
- **Chữ thật:** 📣 “Bóp còi (H)”, 👋 “Vẫy tay (V)”, chữ phím H, V.
- **Dữ liệu hiện ra:** không có số lần còn lại.
- **Việc người chơi làm được:** H hoặc bấm: còi; bạn trong nhóm ở gần 150 m nghe được (to nhất trong 10 m); người ven đường quay lại vẫy; đàn vật đi nhanh hơn. V hoặc bấm: tay lái vẫy; người ven đường vẫy lại; bạn cùng nhóm **không thấy** cái vẫy này. Không tốn tiền, không tốn sức.
- **Trạng thái (4):** thường; vừa bấm (180 ms, nền xanh, nhỏ lại 6%); hết lượt (3 lần trong 5 giây, mờ 45%); bị khoá (game đứng lại, đang ngã, người đi bộ).
- **Ưu tiên:** phụ, nhưng là hai nút vui nhất và hay bấm nhất.
- **Ràng buộc cho người thiết kế:** còi và vẫy có lượt tính riêng.
- **Chỗ dở hiện nay:** nút mờ mà không nói đang chờ hồi hay bị khoá vì lý do khác.

### 10.41 Menu ☰ (`HudMenu`, phần menu)

- **Khi nào hiện / khi nào đóng:** bấm ☰ (không có phím). Đóng bằng “Đóng”, Esc, hoặc chọn một mục. Mở được cả lúc đang ngã xe.
- **Chữ thật:** tiêu đề “Menu hành trình”, nút “Đóng”; các dòng theo thứ tự: 🗺️ “Bản đồ” N, 🎒 “Balo” B, 📸 “Chụp ảnh” P, 🎵 “Nhạc” M, 💬 “Chat nhóm” Enter (chỉ đi nhóm), 🛵 “Tự lái” L (không có với người ngồi sau, người đi bộ), 📜 “Sổ nhiệm vụ” J; nút cuối “⚙ Cài đặt” (chữ gốc “Cài đặt”).
- **Dữ liệu hiện ra:** số tin chưa đọc cạnh 💬, số việc cạnh 📜.
- **Việc người chơi làm được:** chọn mục: menu đóng rồi mở bảng đó. Mở menu là **xe dừng ngay về 0** và tự lái tắt.
- **Trạng thái (3):** một mình (6 dòng); đi nhóm (7 dòng); có dòng bị khoá (mờ) khi đang ngã hoặc đang ở bảng khác.
- **Ưu tiên:** che giữa màn.
- **Ràng buộc cho người thiết kế:** hộp rộng 360 px; tối đa 7 dòng + 1 nút, mỗi dòng 48 px. Không có mục thoát chuyến, bắt đầu lại, hay về màn đầu.
- **Chỗ dở hiện nay:** không có cách nào kết thúc sớm chuyến đi; trên điện thoại vẫn hiện chữ phím dù không có bàn phím.

### 10.42 Cài đặt (`HudMenu`, phần cài đặt)

- **Khi nào hiện / khi nào đóng:** từ ☰ bấm “⚙ Cài đặt”. Đóng bằng “Đóng” hoặc Esc (đóng hẳn, **không quay lại menu**).
- **Chữ thật:** “Cài đặt”; khung “Âm thanh”: “Xe và thiên nhiên”, “Hiệu ứng”; “Ghim nút thường dùng lên màn hình”; các dòng tên nút như 10.41; “Khôi phục mặc định”; “Ngôn ngữ”: “Tiếng Việt”, “English”.
- **Dữ liệu hiện ra:** hai thanh âm lượng từ 0 tới 1 (bước 0,01), không ghi số.
- **Việc người chơi làm được:** kéo âm lượng; tích để ghim hoặc bỏ ghim (đổi ngay); khôi phục 4 nút mặc định; đổi ngôn ngữ (đổi ngay cả game).
- **Trạng thái (2):** một mình (6 ô ghim), đi nhóm (7 ô ghim).
- **Ưu tiên:** phụ.
- **Ràng buộc cho người thiết kế:** cao hơn màn hình 720 px nên phải cuộn; âm lượng nhạc nằm ở bảng nhạc, không ở đây. Đây là nơi duy nhất đổi ngôn ngữ khi đang chơi.
- **Chỗ dở hiện nay:** 📣 👋 không có trong danh sách ghim nên người chơi không gỡ được; không có nút quay lại.

### 10.43 Thông báo nhiệm vụ (`QuestNotice`)

- **Khi nào hiện / khi nào đóng:** khi xong một bước hoặc xong cả việc. Ở lại cho tới khi bấm “Đóng”. **Không có phím.** Xe vẫn chạy. Nếu đang trong menu nơi ghé thì nằm ở đầu menu; đang chụp ảnh thì dời lên trên 110 px. Tạm ẩn khi có phim, thẻ sự kiện, tổng kết.
- **Chữ thật:** lời của người nhận việc; “Việc kế tiếp: {bước}” (chữ gốc “Việc kế tiếp”); “Bạn nhận được: {tiền}” (chữ gốc “Bạn nhận được”); “Hàng bị ngã xe nên tiền thưởng còn một nửa (làm tròn lên nghìn đồng).”; “Kỷ vật: {name}”; “Máy không lưu được kỷ vật.”; “Đóng”. Ví dụ xong việc: “Để bà đưa sát lại xem nào... Đẹp quá. Cháu bà sẽ nhớ nhà lắm đây.” + “Bạn nhận được: 50.000 đ” + “Kỷ vật: Móc khoá quả còn”. Ví dụ xong một bước: “Hàng thêu trên áo này trông quen lắm. Hình như nhà ấy chuyển về Mèo Vạc rồi, bạn hỏi thử xem.” + “Việc kế tiếp: Hỏi thăm ở Mèo Vạc”.
- **Dữ liệu hiện ra:** thưởng 50.000–200.000 đ mỗi việc (nửa số đó nếu hàng bị ngã); 0–2 kỷ vật. Tên kỷ vật dài nhất “Khung ảnh hoàng hôn” (19 ký tự). Không ghi tên việc, không ghi ai đang nói.
- **Việc người chơi làm được:** “Đóng”.
- **Trạng thái (5):** xong bước; xong việc; xong việc bị trừ nửa; có kỷ vật; máy không lưu được kỷ vật. Một thông báo có thể gộp nhiều việc xong cùng lúc.
- **Ưu tiên:** cao: là phần thưởng của trò chơi, nên nổi bật mà không che đường.
- **Ràng buộc cho người thiết kế:** lời dài nhất 136 ký tự, cộng “Việc kế tiếp” hoặc tiền + 2 kỷ vật; hiện trong hộp tối đa 360 px, thiếu chỗ thì cuộn trong hộp. Trên điện thoại hộp ở trên 300 đè lên lời báo khẩn (trên 292) và đẩy nút “Nhấn E để ghé” xuống sát đáy, cao tối đa 44 px (`t34-notice-mobile.png`).
- **Chỗ dở hiện nay:** không có tên việc, không có chân dung hay tên người nói, chữ trơn.

### 10.44 Lời báo kết quả ở đáy màn (lớp `.poi-toast`)

- **Khi nào hiện / khi nào đóng:** sau một hành động ở nơi ghé, gọi tiếp xăng, chọn trong thẻ sự kiện, hoặc trò chơi nhỏ. Tự mất sau 3,5 giây.
- **Chữ thật:** các câu ở mục 8a. Với thẻ sự kiện là “{lựa chọn} · {kết quả}”, ví dụ “Đi tiếp cẩn thận · Đã hoàn tất!”.
- **Dữ liệu hiện ra:** không ghi số tiền vừa trả, số chỉ số vừa đổi.
- **Việc người chơi làm được:** không có.
- **Trạng thái (2):** thành công, không được (cùng một kiểu, không phân biệt màu).
- **Ưu tiên:** vừa.
- **Ràng buộc cho người thiết kế:** câu dài nhất 67 ký tự (chở hàng nhiệm vụ). Lời báo của menu và của thẻ sự kiện cùng chỗ, có thể đè nhau.
- **Chỗ dở hiện nay:** đè lên dòng chân trang (`t11-fog-mapileng.png`), xa mắt nhìn, câu chung chung.

### 10.45 Đi đôi: người lái (`TandemHud`)

- **Khi nào hiện / khi nào đóng:** suốt lúc đi đôi. Ẩn khi game đứng lại vì balo, thẻ sự kiện, chụp ảnh, ngã, cứu hộ, trò chơi nhỏ.
- **Chữ thật:** nút “Đổi lái”, “Xuống xe”; gợi ý “Mệt rồi, dừng xe để đổi lái nhé”; lý do nút mờ: “Dừng xe để đổi lái hoặc xuống xe”, “Chờ hoạt động hiện tại kết thúc”, “Bạn đồng hành đang mất kết nối”; mũi tên chỉ đường của người sau ← ↑ → (tên “Rẽ trái”, “Đi thẳng”, “Rẽ phải”); biểu cảm 👋 🙌 💛 😄; đổi lái xong hiện “Đổi lái” 3 giây ở dưới 100 px.
- **Dữ liệu hiện ra:** mũi tên cỡ chữ 64 và biểu cảm cỡ 32, giữa trên cùng, 3 giây.
- **Việc người chơi làm được:** không có phím cho nút nào. Đổi lái, xuống xe chỉ được khi xe dừng hẳn (dưới 1,8 km/h). Đổi lái phải được bạn kia đồng ý.
- **Trạng thái (8):** đang chạy (hai nút mờ); đã dừng; mệt (thể lực dưới 30); đang chờ trả lời; có lời xin; bị từ chối; bạn mất kết nối; vừa đổi lái.
- **Ưu tiên:** mũi tên của bạn ngồi sau là quan trọng nhất; hai nút là phụ khi đang chạy.
- **Ràng buộc cho người thiết kế:** bảng rộng 270, từ trên 260 bên phải, ngay dưới hàng nút ghim. Mũi tên (trên 24) đè lên lời báo khẩn (trên 32).
- **Chỗ dở hiện nay:** khi đang chạy bảng chỉ có hai nút mờ và một câu nhắc, chiếm chỗ vô ích.

### 10.46 Đi đôi: người ngồi sau (`TandemHud`)

- **Khi nào hiện / khi nào đóng:** suốt lúc ngồi sau.
- **Chữ thật:** “Ngồi sau {name}” (không rõ tên thì “bạn đồng hành”); “Chỉ đường” + ← ↑ →; “Biểu cảm” + 👋 “Vẫy chào”, 🙌 “Cổ vũ”, 💛 “Thả tim”, 😄 “Cười vui”; “Đổi lái”; “Xuống xe”.
- **Dữ liệu hiện ra:** tên người lái tối đa 16 ký tự.
- **Việc người chơi làm được:** chỉ đường, thả biểu cảm (chỉ người lái thấy, 3 giây), xin đổi lái, xuống xe. Không lái, không tự lái, không đổ xăng, không sửa xe. Vẫn ghé quán ăn, ngủ, chụp ảnh được.
- **Trạng thái (7):** như người lái, trừ trạng thái mệt.
- **Ưu tiên:** 3 nút chỉ đường và 4 biểu cảm là trò chơi chính của người ngồi sau.
- **Ràng buộc cho người thiết kế:** dòng phím lái và “L: Tự lái” biến mất. Bảng cao khoảng 340 px (`tandem-hud-passenger.png`).
- **Chỗ dở hiện nay:** không thấy phản hồi khi bấm; không có nút “Gọi người tiếp xăng” nên khi xe hết xăng chỉ biết ngồi chờ.

### 10.47 Đi đôi: hộp hỏi xuống xe (`TandemHud`)

- **Khi nào hiện / khi nào đóng:** bấm “Xuống xe”. Đóng bằng “Huỷ” hoặc Esc.
- **Chữ thật:** “Xuống xe”; “Bạn sẽ ở lại đây, xe đi tiếp với bạn đồng hành. Bạn phải đi bộ hoặc gọi xe ôm.”; “Huỷ”; “Xác nhận xuống xe”.
- **Dữ liệu hiện ra:** không có.
- **Việc người chơi làm được:** xác nhận hoặc huỷ.
- **Trạng thái (2):** được xác nhận; nút mờ nếu xe đã chạy lại.
- **Ưu tiên:** che màn.
- **Ràng buộc cho người thiết kế:** game **không** đứng lại phía sau hộp này.
- **Chỗ dở hiện nay:** hai nút giống hệt nhau, khó phân biệt nút nguy hiểm.

### 10.48 Đi đôi: lời mời và lời xin (`TandemHud`)

- **Khi nào hiện / khi nào đóng:** khi bạn cùng nhóm mời hoặc xin. Hết hạn sau 30 giây.
- **Chữ thật:** “{name} muốn đổi lái”, “{name} mời bạn đi đôi”, “{name} mời bạn lên xe”; “Đồng ý”, “Từ chối”; phía người gửi: “Đang chờ {name} trả lời…”; “Lời yêu cầu đã bị từ chối hoặc hết hạn” (3,5 giây); nút đón người đi bộ “Đón {name}”.
- **Dữ liệu hiện ra:** không đếm ngược 30 giây.
- **Việc người chơi làm được:** đồng ý, từ chối. Nút “Đón {name}” hiện khi xe dừng trong 10 m quanh bạn đang đi bộ.
- **Trạng thái (5):** xin đổi lái; mời đi đôi; mời lên xe; đang chờ; bị từ chối.
- **Ưu tiên:** cao: có người đang chờ trả lời.
- **Ràng buộc cho người thiết kế:** chỉ bấm chuột hoặc chạm, không phím. Có thể có nhiều nút “Đón” nếu nhiều bạn đi bộ ở gần.
- **Chỗ dở hiện nay:** nằm chung bảng bên phải, dễ bỏ sót khi đang chạy.

### 10.49 Đi bộ sau khi xuống xe và gọi xe ôm (`TandemHud`, trạng thái bị bỏ lại)

- **Khi nào hiện / khi nào đóng:** từ lúc xuống xe đôi tới khi thuê xe mới, được bạn đón, hoặc về bằng xe khách.
- **Chữ thật:** “Bạn đang đi bộ” + nút “Gọi xe ôm”; “Xe ôm đang tới…” + “Tua nhanh”; “Đang đi xe ôm tới điểm thuê xe” + “Tua nhanh ×4”; “Giá {fare} · Chờ {minutes} phút”; “Không đủ tiền.”; “Không gọi được”.
- **Dữ liệu hiện ra:** giá 8.000 đ mỗi km, thấp nhất 30.000 đ; chờ 10–20 phút game; ví dụ thật “Giá 30.000 đ · Chờ 17 phút”. Đi bộ rất chậm và hao thể lực gấp đôi; thể lực về 0 thì không đi được nữa.
- **Việc người chơi làm được:** đi bộ bằng phím lái; gọi xe ôm; tua nhanh lúc chờ; bật tua ×4 khi đang ngồi xe ôm.
- **Trạng thái (5):** đi bộ; chờ xe ôm; ngồi xe ôm; gọi thất bại vì tiền; gọi thất bại vì lý do khác.
- **Ưu tiên:** cao: người chơi đang mắc kẹt.
- **Ràng buộc cho người thiết kế:** đồng hồ tốc độ, xăng vẫn hiện dù không có xe; 📣 👋 mờ.
- **Chỗ dở hiện nay:** không cho biết điểm thuê xe gần nhất cách bao xa.

### 10.50 Bảng thuê xe (`RentalPanel`)

- **Khi nào hiện / khi nào đóng:** người bị bỏ lại đứng trong 80 m quanh một trong **4 điểm thuê xe**: “TP Hà Giang”, “Yên Minh”, “Phố cổ Đồng Văn”, “Mèo Vạc”. Đi xe ôm tới thì hiện khi xe dừng. Mất khi thuê xong hoặc rời xa.
- **Chữ thật:** “Điểm thuê xe {name}”; mỗi xe: “Wave 110” / “Exciter 150” / “XR150”, “Tốc độ tối đa: {speed} km/h” (60 / 80 / 70), “Giá thuê đầy đủ: {price} — bạn tự trả, không chia” (300.000 đ / 500.000 đ / 900.000 đ), nút “Thuê xe này”; cuối bảng “Về bằng xe khách”; lỗi “Không đủ tiền.”, “Chưa thể thực hiện tại đây.” Hộp hỏi về xe khách: “Về bằng xe khách sẽ kết thúc chuyến đi của riêng bạn. Bạn có muốn về không?”, “Huỷ”, “Về bằng xe khách”.
- **Dữ liệu hiện ra:** 3 xe, giá, tốc độ. Không hiện số tiền đang có ngay trong bảng.
- **Việc người chơi làm được:** thuê (trả đủ giá, xe mới đầy xăng), hoặc về bằng xe khách. Không có phím.
- **Trạng thái (4):** bình thường; thiếu tiền; không thực hiện được; đang hỏi về xe khách.
- **Ưu tiên:** cao.
- **Ràng buộc cho người thiết kế:** hộp 330 px bên trái, trên 160, che bản đồ nhỏ và toàn bộ đồng hồ, ví tiền (`tandem-3d-taxi.png`).
- **Chỗ dở hiện nay:** che mất ví tiền đúng lúc cần xem tiền; chữ dài lặp lại ba lần.

### 10.51 Nút “Nhấn E để ghé” (`StopMenu`, lớp `.poi-prompts`)

- **Khi nào hiện / khi nào đóng:** khi tốc độ dưới 15 km/h **và** có nơi nhỏ trong 120 m, hoặc điểm dừng lớn trong 200 m (cả phía trước lẫn phía sau). Mất khi chạy nhanh hơn 15 km/h, đi xa, hoặc game đứng lại.
- **Chữ thật:** “Nhấn E để ghé {tên}” (chữ gốc “Nhấn E để ghé”). Dấu ★ đứng trước khi đây là nơi làm nhiệm vụ, ❗ khi có người nhờ việc. Ví dụ: “Nhấn E để ghé 2 Cô lùn quán”, “❗Nhấn E để ghé TP Hà Giang”.
- **Dữ liệu hiện ra:** tên nơi (mục 5). Không có loại nơi, giá, khoảng cách.
- **Việc người chơi làm được:** E mở menu của nơi **đầu tiên** (nơi nhỏ trước, điểm dừng lớn sau); muốn mở điểm dừng lớn khi có quán bên cạnh thì phải bấm chuột hoặc chạm. Bấm xong xe về 0 và game đứng lại.
- **Trạng thái (5):** không có; một nơi nhỏ; một điểm dừng lớn; cả hai (hai nút đều ghi “Nhấn E” nhưng E chỉ mở nút đầu); có dấu ★ hoặc ❗.
- **Ưu tiên:** cao khi xe gần dừng: đây là cửa vào của gần hết nội dung game.
- **Ràng buộc cho người thiết kế:** tối đa 2 nút ghé + 1 nút gọi tiếp xăng. Tên dài thì nút xuống 2 dòng (`t34-notice.png`). Người ngồi sau và người đi bộ không thấy nút của cây xăng, tiệm sửa; nhưng phím E vẫn mở chúng, nên có lúc màn ghi “Nhấn E để ghé Yên Minh” mà E lại mở cây xăng.
- **Chỗ dở hiện nay:** nút to che đúng lưng xe và mặt đường; trong thành phố hai nút hiện suốt khi dừng; không biết đó là quán ăn, cây xăng hay chỗ ngủ.

### 10.52 Điểm dừng lớn sắp tới — hiện KHÔNG có gì trên giao diện (không có component)

- **Khi nào hiện / khi nào đóng:** không có. Thẻ 10.14 chỉ báo nơi nhỏ, không bao giờ báo 11 điểm dừng lớn.
- **Chữ thật:** không có.
- **Dữ liệu hiện ra:** trong cảnh 3D có biển to ghi tên (10.60), thấy từ xa khi trời quang. Bảng 11 điểm ở mục 5 có đủ km để tính quãng đường còn lại tới điểm dừng kế tiếp.
- **Việc người chơi làm được:** mở bản đồ lớn để đoán.
- **Trạng thái (0 trên màn).**
- **Ưu tiên:** nên cao: mục tiêu của chuyến đi chính là các điểm này.
- **Ràng buộc cho người thiết kế:** tên dài nhất 17 ký tự. Đi ngược chiều thì điểm kế tiếp là điểm có số km nhỏ hơn. Trên nhánh Lũng Cú chỉ có một điểm, trên vòng về chỉ có Du Già.
- **Chỗ dở hiện nay:** màn lái không trả lời được câu hỏi sắp tới đâu rồi.

### 10.53 Đi nhóm: đang tụt lại (`GroupLag`)

- **Khi nào hiện / khi nào đóng:** khi mình hoặc bạn khác cách người đi đầu trên 2 km; tắt khi còn dưới 1,8 km. Người đã về đích và người được chở không tính.
- **Chữ thật:** “Bạn đang tụt lại {km} km so với đoàn”; “{nickname} đang tụt lại {km} km”; “+{count}”.
- **Dữ liệu hiện ra:** 1 chữ số lẻ, dấu phẩy (“3,0 km”). Tối đa 2 dòng, dòng của mình trước, rồi người xa nhất; còn lại gộp thành “+{count}”.
- **Việc người chơi làm được:** không bấm được.
- **Trạng thái (4):** không; chỉ mình; chỉ bạn khác; nhiều người.
- **Ưu tiên:** vừa.
- **Ràng buộc cho người thiết kế:** ở lại rất lâu (cả chục phút), nên cần dạng gọn. Biệt danh 16 ký tự. Nhóm tối đa 10 người.
- **Chỗ dở hiện nay:** to bằng một lời báo khẩn, chắn giữa trên suốt chặng (`group-hud-lag.png`); trên điện thoại bị ép vào cột 134 px.

### 10.54 Đi nhóm: bạn ngã xe, bạn được cứu hộ (`FriendEvents`)

- **Khi nào hiện / khi nào đóng:** ngay khi một bạn ngã hoặc rơi vực; mất sau 5 giây. Mỗi bạn một lời, tối đa 2 lời cùng lúc.
- **Chữ thật:** “{nickname} vừa ngã xe!”, “{nickname} đang được cứu hộ”.
- **Dữ liệu hiện ra:** chỉ có tên; không nói ngã nặng hay nhẹ, ở đâu, cách bao xa.
- **Việc người chơi làm được:** không bấm được.
- **Trạng thái (2).**
- **Ưu tiên:** vừa.
- **Ràng buộc cho người thiết kế:** nằm chung cột với 10.53 và 10.14.
- **Chỗ dở hiện nay:** cùng kiểu với lời báo hết xăng nên dễ tưởng chuyện của mình.

### 10.55 Đi nhóm: nhãn tên trên đầu bạn (`world/RemoteRiders.ts`)

- **Khi nào hiện / khi nào đóng:** bạn trong vòng 200 m (xe của bạn vẽ tới 1.500 m).
- **Chữ thật:** tên bạn; dòng hai khi không chạy: “Ngã xe”, “Đang được cứu hộ”, “Đang ăn”, “Đang sửa xe”, “Đang ngủ”, “Đang sơ cứu”, “Đang chụp ảnh”, “Đang bận”, “Đã về đích”, “Đang đổ xăng”, “Đang nghỉ chân”, “Đang đi bộ”, “Đang chờ xe ôm”, “Đang đi xe ôm”.
- **Dữ liệu hiện ra:** hộp màu nhạt, chữ trắng viền tối `#29364d`.
- **Việc người chơi làm được:** không có.
- **Trạng thái (15):** đang chạy (chỉ tên) + 14 hoạt động.
- **Ưu tiên:** vừa.
- **Ràng buộc cho người thiết kế:** nằm trong cảnh 3D, luôn quay về phía người chơi; tên dài tự thu nhỏ rồi cắt bằng “…”. Tối đa 9 nhãn, có thể chồng nhau.
- **Chỗ dở hiện nay:** màu nhãn không trùng màu chấm của bạn trên bản đồ.

### 10.56 Đi nhóm: chat trên màn lái (`ChatPanel`)

- **Khi nào hiện / khi nào đóng:** mở bằng Enter, nút 💬 hoặc ☰; đóng bằng “Đóng chat” hoặc Esc. Tin mới khi đang đóng: hiện bong bóng 4 giây. Game **không** đứng lại.
- **Chữ thật:** “Chat nhóm”, “Đóng chat”, “Gửi lời chào tới cả đoàn nhé!” (chưa có tin), “Nhắn cho cả đoàn…”, “Gửi”, “⚠ chưa gửi được”, “Chậm lại chút nhé…”; tin nhanh 👍 ⛽ 📸 🛑 😴; bong bóng dạng {biệt danh}: {tin nhắn}, ví dụ trong ảnh thử “Minh: Chào cả nhóm”.
- **Dữ liệu hiện ra:** 50 tin gần nhất, mỗi tin tối đa 200 ký tự; số tin chưa đọc trên nút.
- **Việc người chơi làm được:** gõ, gửi, bấm tin nhanh. Đang gõ thì phím lái không chạy (xe vẫn trôi hoặc tự lái vẫn chạy).
- **Trạng thái (7):** đóng; đóng có tin mới; bong bóng; mở trống; mở có tin; gửi lỗi; gửi quá nhanh.
- **Ưu tiên:** vừa.
- **Ràng buộc cho người thiết kế:** khung rộng 340 px. Màn cao hơn 900 px: trái 24, từ trên 270 tới dưới 310, không che đồng hồ. Màn cao 701–900 px: trái 240, từ trên 210 tới dưới 80, **che vòng 🍜 💧 và một phần nút ghé**. Màn cao tới 700 px: trái 260, từ trên 110 tới dưới 80. Điện thoại: rộng hết màn, từ trên 180 tới dưới 280.
- **Chỗ dở hiện nay:** che bảng đồng hồ lúc xe đang chạy (`chat-hud.png`).

### 10.57 Đi nhóm: chụp chung (`GroupPhotoHud`)

- **Khi nào hiện / khi nào đóng:** nút luôn có với **chủ phòng** khi lái; bạn khác chỉ thấy khi chủ phòng mở chụp chung. Buổi chụp tự huỷ sau 60 giây.
- **Chữ thật:** chủ phòng: “📸 Chụp chung”, “📸 Chụp ({count} sẵn sàng)” (ví dụ 2/3), “Huỷ”; bạn khác: “Tạo dáng rồi bấm Sẵn sàng”, “Sẵn sàng”, “Bỏ sẵn sàng”; đếm ngược số to 3, 2, 1 + “Tạo dáng nào!”; báo lỗi: “Đoàn đang chụp chung ở km {km}, bạn ở xa quá”, “Đoàn đang chụp chung, xong việc rồi chụp sau nhé”; chờ: “Chờ chút rồi chụp tiếp”.
- **Dữ liệu hiện ra:** số người sẵn sàng; phải ở trong 60 m; đếm ngược 3 giây; chờ 10 giây giữa hai lần.
- **Việc người chơi làm được:** các nút trên, không có phím.
- **Trạng thái (7):** chờ; đang tạo dáng (chủ, bạn); sẵn sàng; đếm ngược; quá xa; đang bận; đang nghỉ giữa hai lần (nút mờ).
- **Ưu tiên:** phụ khi chạy; đếm ngược chiếm giữa màn.
- **Ràng buộc cho người thiết kế:** số đếm cỡ 80–150 px giữa màn.
- **Chỗ dở hiện nay:** trên điện thoại đè lên nút “Nhấn E để ghé” (`group-friend-event.png`).

### 10.58 Nhạc thu gọn và khung YouTube (`MusicPanel`)

- **Khi nào hiện / khi nào đóng:** khi có bài đang phát hoặc tạm dừng, ngay dưới hàng nút. Khung YouTube 200×200 hiện suốt khi bài đang chọn là của YouTube, cả lúc tạm dừng hay lỗi; tắt bằng nút ✕ trên khung (“Dừng YouTube”).
- **Chữ thật:** tên bài hoặc đài (ví dụ trong ảnh thử “VOV Việt Nam”; tên thật lấy từ mạng nên dài ngắn tuỳ bài); “Phát”, “Tạm dừng”, “Bài sau” (tên nút); “Bấm ▶ để phát”; “Bấm ▶ ngay trong khung YouTube để phát”.
- **Dữ liệu hiện ra:** tên bài cắt bằng “…”.
- **Việc người chơi làm được:** phát, dừng, bài sau; M mở bảng nhạc đầy đủ.
- **Trạng thái (5):** không có nhạc (ẩn); đang phát; tạm dừng; chờ người chơi bấm phát; đang có khung YouTube.
- **Ưu tiên:** thấp.
- **Ràng buộc cho người thiết kế:** ô rộng 260 (180 khi có YouTube). Khung YouTube ở trên 140 phải 24, đẩy hàng nút và ô nhạc sang trái. Có nút trên khung để tắt hẳn.
- **Chỗ dở hiện nay:** khung YouTube chiếm góc phải suốt chuyến.

### 10.59 Bong bóng lời chào của người ven đường (`world/GreetingBubble.ts`)

- **Khi nào hiện / khi nào đóng:** sau khi bóp còi (H) hoặc vẫy tay (V) gần người: trong 70 m phía trước, 15 m phía sau, 25 m hai bên. Nửa số người có nói; mỗi người nói một lần. Bong bóng ở lại 4,5 giây, mỗi lúc một cái.
- **Chữ thật:** người lớn: “Đi đường cẩn thận nhé!”, “Chào bạn! Đi chơi vui nhé!”, “Đi đâu đấy? Đường còn xa lắm!”, “Nyob zoo! Chào bạn nhé!”, “Đường đèo cua gắt, đi chậm thôi!”, “Hôm nào ghé nhà uống nước nhé!”, “Trên đèo lạnh lắm, nhớ mặc ấm!”, “Đi bình an nhé!”; trẻ em: “Em chào anh chị ạ!”, “Ôi, xe đẹp quá!”, “Cho em đi với!”, “Bấm còi nữa đi ạ!”, “Đi chơi vui nhé anh chị ơi!”.
- **Dữ liệu hiện ra:** 8 câu người lớn, 5 câu trẻ em.
- **Việc người chơi làm được:** chỉ xem.
- **Trạng thái (2):** không, có.
- **Ưu tiên:** thấp nhưng tạo không khí.
- **Ràng buộc cho người thiết kế:** nằm trong cảnh 3D, tối đa 2 dòng, câu dài nhất 32 ký tự; luôn nằm **dưới** các thẻ giao diện nên có thể bị che.
- **Chỗ dở hiện nay:** không rõ nét khi ở xa.

### 10.60 Biển báo bên đường (`world/PoiMarkers.ts`)

- **Khi nào hiện / khi nào đóng:** luôn có trong cảnh, tại mỗi nơi ghé; thấy tới khoảng 1.500 m khi trời quang.
- **Chữ thật:** biển nơi nhỏ chỉ có biểu tượng. Biển điểm dừng lớn có tên (mục 5), xếp hai dòng.
- **Dữ liệu hiện ra:** nền tròn: quán ăn `#ffc49e` 🍜, cây xăng `#a8dbf4` ⛽, chỗ ngủ `#d9c2f0` hình giường, sửa xe `#b1e8cf` 🔧. Điểm dừng lớn dùng biển tím hình giường, to gấp rưỡi.
- **Việc người chơi làm được:** không có.
- **Trạng thái (5 loại biển).**
- **Ưu tiên:** vừa; là cách chính để nhận ra nơi ghé từ xa.
- **Ràng buộc cho người thiết kế:** luôn quay về phía người chơi.
- **Chỗ dở hiện nay:** “TP Hà Giang” mang hình giường như khách sạn (`t28-gauges-desktop.png`); màu biển khác màu chấm trên bản đồ.

### 10.61 Đàn vật và xe khác trên đường (`LifeLayer`, `TrafficLayer`, cảnh 3D, chỉ ảnh hưởng lời báo)

- **Khi nào hiện / khi nào đóng:** đàn dê, trâu (tối đa 8 con) bắt đầu qua đường khi người chơi còn cách 90 m. Xe ngược chiều: xe máy 36 km/h, xe tải 25, xe khách 29.
- **Chữ thật:** “Đang chờ đàn vật qua đường”, “Đang chờ xe phía trước” (chỉ khi tự lái); đâm phải: “Va vào xe!”.
- **Dữ liệu hiện ra:** không có.
- **Việc người chơi làm được:** H làm đàn vật đi nhanh gấp 1,8 trong 3 giây.
- **Trạng thái (0 trên màn khi lái tay).**
- **Ưu tiên:** vừa.
- **Ràng buộc cho người thiết kế:** lái tay thì không có cảnh báo trước.
- **Chỗ dở hiện nay:** không gợi ý bấm còi.

### 10.62 Ngắm cảnh (`ride/look-around.ts`)

- **Khi nào hiện / khi nào đóng:** kéo chuột hoặc ngón tay trên cảnh, hoặc giữ Z / C. Nhả 1,5 giây thì quay về nếu xe đang chạy.
- **Chữ thật:** chỉ một đoạn trong dòng phím: “Kéo chuột hoặc Z/C để ngắm cảnh” (nằm trong “H: Còi · V: Vẫy tay · W/↑ ga · S/↓ phanh · A/D lái · Kéo chuột hoặc Z/C để ngắm cảnh”).
- **Dữ liệu hiện ra:** không có.
- **Việc người chơi làm được:** xoay ngang tự do, ngẩng cúi có giới hạn.
- **Trạng thái (3):** nhìn thẳng, đang xoay, đang tự quay về.
- **Ưu tiên:** không có giao diện.
- **Ràng buộc cho người thiết kế:** vùng trống của màn hình phải kéo được, đừng phủ kín bằng thẻ bấm được.
- **Chỗ dở hiện nay:** khi đang nhìn sang bên, giao diện không nhắc rằng đầu xe hướng khác.

### 10.63 Vào chế độ chụp ảnh (`PhotoCamera`, chỉ phần chuyển màn)

- **Khi nào hiện / khi nào đóng:** P hoặc nút 📸; thoát bằng P, Esc hoặc “Thoát”. Không vào được khi game đang đứng lại.
- **Chữ thật:** nút “Chụp ảnh”. Ghi nguồn “© OpenStreetMap contributors” vẫn ở lại trong chế độ ảnh.
- **Dữ liệu hiện ra:** toàn khung lái ẩn đi, thay bằng bảng chụp ảnh (thuộc phần kiểm kê khác).
- **Việc người chơi làm được:** xem mục 6c.
- **Trạng thái (2):** đang lái, đang chụp.
- **Ưu tiên:** vừa.
- **Ràng buộc cho người thiết kế:** thông báo nhiệm vụ và lời nhắc bụi rậm vẫn hiện trong chế độ ảnh.
- **Chỗ dở hiện nay:** không có.

### 10.64 Dấu hộ chiếu khi tới điểm mới — hiện chỉ có âm thanh (không có component)

- **Khi nào hiện / khi nào đóng:** lần đầu tới một điểm dừng lớn, game đóng dấu vào hộ chiếu và phát tiếng đóng dấu.
- **Chữ thật:** không có chữ nào trên màn lái.
- **Dữ liệu hiện ra:** không có.
- **Việc người chơi làm được:** xem hộ chiếu ở màn chuẩn bị, không xem được khi đang lái.
- **Trạng thái (0 trên màn).**
- **Ưu tiên:** nên cao: đây là khoảnh khắc được thưởng.
- **Ràng buộc cho người thiết kế:** 11 dấu có thể có; thường đi cùng nút “Nhấn E để ghé” và lời “Đã tới {stop}. Bấm L để đi tiếp”.
- **Chỗ dở hiện nay:** tắt tiếng thì không biết mình vừa có dấu.

### 10.65 Đang tải và lỗi tải (`Hud`, `World`)

- **Khi nào hiện / khi nào đóng:** lúc vào game và khi chạy tới vùng chưa tải xong địa hình.
- **Chữ thật:** “Đang tải...” (chữ giữa màn, không khung); “Đang tải địa hình…” (hộp trắng giữa màn); “Không tải được dữ liệu — hãy tải lại trang”.
- **Dữ liệu hiện ra:** không có phần trăm.
- **Việc người chơi làm được:** lỗi thì tự tải lại trang, không có nút.
- **Trạng thái (3):** tải lần đầu, tải địa hình, lỗi. Hai chữ đang tải có thể hiện cùng lúc.
- **Ưu tiên:** che giữa màn.
- **Ràng buộc cho người thiết kế:** nút “Nhấn E để ghé” ở 45% chiều cao có thể chồng lên chữ tải ở 48%.
- **Chỗ dở hiện nay:** hai kiểu chữ khác nhau cho một việc; lỗi không có nút tải lại.

### 10.66 Chưa lưu được tiến độ (lớp `.hud-save-failed`)

- **Khi nào hiện / khi nào đóng:** khi lưu thất bại (game tự lưu mỗi 30 giây và ở các mốc). Mất khi lưu lại được.
- **Chữ thật:** “Chưa lưu được tiến độ”
- **Dữ liệu hiện ra:** không có.
- **Việc người chơi làm được:** không có.
- **Trạng thái (2).**
- **Ưu tiên:** vừa, có thể ở lại rất lâu.
- **Ràng buộc cho người thiết kế:** dưới 44 px giữa màn, nằm trên các lời báo.
- **Chỗ dở hiện nay:** không nói vì sao (thường là bộ nhớ trình duyệt đầy hoặc duyệt ẩn danh), không nói mất gì.

### 10.67 Chân màn: dòng phím, dòng kỹ thuật, ghi nguồn (`FpsMeter`, `DataCredits`)

- **Khi nào hiện / khi nào đóng:** luôn hiện khi lái. Dòng phím ẩn với người ngồi sau, người đi bộ. “L: Tự lái” ẩn thêm ở độ khó Thật.
- **Chữ thật:** “H: Còi · V: Vẫy tay · W/↑ ga · S/↓ phanh · A/D lái · Kéo chuột hoặc Z/C để ngắm cảnh”; “L: Tự lái”; “FPS” {n} · “Đoạn đường” {n} · “Ô địa hình” {n}; “© OpenStreetMap contributors”; nút “Nguồn dữ liệu”.
- **Dữ liệu hiện ra:** FPS và số mảnh cảnh đang tải (ví dụ “FPS 60 · Đoạn đường 15 · Ô địa hình 39”).
- **Việc người chơi làm được:** bấm “Nguồn dữ liệu”.
- **Trạng thái (3):** người lái; người lái ở Thật; người ngồi sau hoặc đi bộ.
- **Ưu tiên:** thấp nhất. Dòng phím chỉ cần cho người mới; dòng FPS là của người làm game, người chơi không cần.
- **Ràng buộc cho người thiết kế:** “© OpenStreetMap contributors” **bắt buộc** hiện, cả khi chụp ảnh, tổng kết và mở bản đồ lớn. Dòng phím dài 84 ký tự.
- **Chỗ dở hiện nay:** trên điện thoại xuống 3–4 dòng, chiếm gần 120 px đáy màn (`t28-gauges-mobile.png`).

### 10.68 Hộp “Nguồn dữ liệu” (`DataCredits`)

- **Khi nào hiện / khi nào đóng:** bấm “Nguồn dữ liệu”; bấm ra ngoài hoặc Esc để đóng. Game không đứng lại.
- **Chữ thật:** “Nguồn dữ liệu”; “© OpenStreetMap contributors”; “OpenFreeMap” / “© OpenMapTiles”; “Độ cao: Mapzen Terrain Tiles (AWS)”; “SRTM và GMTED2010 do USGS cung cấp”; “ETOPO1 toàn cầu: NOAA”; “Ghi nguồn địa hình”; “Weather data by Open-Meteo.com”; “CC BY 4.0”; “Giấy phép thư viện mã nguồn mở”.
- **Dữ liệu hiện ra:** các đường dẫn mở thẻ mới.
- **Việc người chơi làm được:** mở đường dẫn.
- **Trạng thái (2):** đóng, mở.
- **Ưu tiên:** thấp nhất, nhưng bắt buộc có.
- **Ràng buộc cho người thiết kế:** rộng tối đa 340 px, có thể chuyển vào ☰ miễn là vẫn tìm thấy dễ dàng.
- **Chỗ dở hiện nay:** nút to ngang nút chính của game.

### 10.69 Chế độ bay thử (`FlyCamera`, chỉ người làm game)

- **Khi nào hiện / khi nào đóng:** mở địa chỉ có `?fly=1`.
- **Chữ thật:** “+ / − tốc độ · Space dừng / tiếp tục”.
- **Dữ liệu hiện ra:** tốc độ là “—”, chỉ có km.
- **Việc người chơi làm được:** không dành cho người chơi.
- **Trạng thái (1).**
- **Ưu tiên:** không cần thiết kế.
- **Ràng buộc cho người thiết kế:** không có.
- **Chỗ dở hiện nay:** không có.

---

## 11. Những thứ hiện CÙNG LÚC, xếp theo vùng màn hình

Số tính ra ở mục này lấy từ vị trí trong mã và chiều cao đo trên ảnh chụp (một lời báo một dòng cao khoảng 49 px, một nút ghé cao khoảng 49 px, cách nhau 8 px).

### 11.1 Giữa trên (đông nhất)

| Thứ tự từ trên xuống | Bắt đầu ở | Ở lại bao lâu |
| --- | --- | --- |
| Mũi tên chỉ đường hoặc biểu cảm của bạn ngồi sau | 24 | 3 giây |
| Lời báo tự lái (đã tới, đã tắt, đang chờ) | 32 | 4 giây; riêng “đang chờ” ở lại tới khi thông |
| Bảng báo ngã xe **hoặc** một lời báo kéo dài (hết xăng > kiệt sức > xe hỏng) | ngay dưới lời báo tự lái | 3–6 giây; hoặc tới khi hết nguyên nhân |
| Đang tụt lại (tối đa 2 dòng) | 88 | ở lại, có thể cả chục phút |
| Bạn ngã, bạn được cứu hộ (tối đa 2) | dưới dòng trên | 5 giây mỗi lời |
| Thẻ nơi sắp tới | dưới dòng trên, hoặc 140 nếu đứng một mình | ở lại tới khi đi qua |
| “Vực sâu!” | 24% chiều cao | tới khi lùi xa mép |

Chỗ đụng nhau hiện nay (tính ra): hai lời báo xếp chồng ở trên cùng kéo tới khoảng 138, đè lên nhóm “tụt lại” bắt đầu ở 88; bảng báo ngã hai dòng kéo tới khoảng 102 cũng đè; mũi tên chỉ đường (24–125) che hẳn lời báo khẩn; “Vực sâu!” ở màn cao 720 px bắt đầu từ 173, chạm thẻ nơi sắp tới (140–182).

Trường hợp xấu nhất có thật, đi nhóm và đi đôi: mũi tên + lời báo tự lái + lời báo kéo dài + 2 dòng tụt lại + 2 lời bạn ngã + thẻ nơi sắp tới + “Vực sâu!”.

### 11.2 Giữa màn (45%)

Tối đa 3 nút xếp dọc: “Nhấn E để ghé” nơi nhỏ, “Nhấn E để ghé” điểm dừng lớn, “Gọi người tiếp xăng (200.000 đ)”. Kéo từ 45% xuống thêm khoảng 163 px, che lưng xe. Chữ đang tải ở 48% nằm đúng sau các nút này. Hộp thoại (chọn xe khách, menu, thẻ sự kiện) phủ lên trên.

### 11.3 Giữa dưới

| Thứ | Cách đáy | Ở lại |
| --- | --- | --- |
| Thông báo nhiệm vụ | bắt đầu ở 45% + 190 px, cao theo chữ | tới khi bấm “Đóng” |
| “Đổi lái” (đi đôi) | 100 | 3 giây |
| “Bụi rậm dày quá, quay lại đường thôi!” | 90 | tới khi quay vào |
| “Chưa lưu được tiến độ” | 44 | tới khi lưu được |
| Lời báo kết quả | 24 | 3,5 giây |
| Dòng FPS ở chân màn | 10 | luôn |

Thông báo nhiệm vụ đè lên lời nhắc bụi rậm và “Đổi lái”. Lời báo kết quả đè lên dòng FPS.

### 11.4 Cột phải

Thẻ giờ (24) → hàng nút ghim (180) → ô nhạc (236) → bảng đi đôi (260) → nút chụp chung (340, hoặc dưới 72 khi đi đôi). Ô nhạc (236–294) và bảng đi đôi (từ 260) **đè lên nhau** khi vừa đi đôi vừa bật nhạc (tính ra). Có YouTube: khung 200 px chiếm từ 140, mọi thứ khác dời sang trái 254.

### 11.5 Cột trái

Tên game + bản đồ nhỏ (22–244) → bảng đồng hồ (dưới 65). Bảng thuê xe (trên 160) che cả hai. Khung chat ở màn cao 701–900 px che nửa phải bảng đồng hồ.

### 11.6 Lớp chồng (số lớn nằm trên)

màn tối khi ngã (dưới mọi thẻ) < thẻ thường < chú giải vòng chỉ số 3 < menu và thẻ sự kiện 5 < lời báo kết quả 6 < cứu hộ 7 < lỗi tải khi cứu hộ, chưa lưu được 8 < khung YouTube 20 < tên nút ghim 40 < menu ☰ 60 < thông báo nhiệm vụ 80 < phim ngắn 100 < bản đồ lớn 150.

Hệ quả: thông báo nhiệm vụ nằm trên cả menu ☰; khung YouTube nằm trên cả menu nơi ghé và thẻ sự kiện.

### 11.7 Thứ tự quan trọng khi mọi thứ cùng tới (suy từ hậu quả trong luật chơi)

1. “Vực sâu!” — vài giây để tránh mất 150–240 phút và 400.000–900.000 đ.
2. Bảng báo ngã xe, cứu hộ — game đang đứng lại.
3. Hết xăng, xe hỏng — đổi hẳn cách xe chạy; kiệt sức — vẫn chạy được nhưng tay lái lắc, mắt mờ.
4. Lời mời, lời xin khi đi đôi, mũi tên chỉ đường — có người đang chờ, hết hạn 30 giây hoặc 3 giây.
5. Tự lái: đã tới, đang chờ, đã tắt.
6. Nút ghé và thẻ nơi sắp tới.
7. Thông báo nhiệm vụ (không gấp, ở lại tới khi đóng).
8. Tụt lại, bạn ngã.
9. Kết quả vừa mua, chưa lưu được, thời tiết, dòng phím.

---

## 12. Điện thoại dọc (rộng ≤ 600 px) và điện thoại ngang

- Dọc: xem cột phải bảng mục 1. Ảnh `t28-gauges-mobile.png`, `t28-pins-mobile.png`, `group-friend-event.png`, `t34-notice-mobile.png`, `t36-l4-waiting-portrait.png`.
- Hàng nút: 3 nút mỗi hàng. Mặc định khi đi một mình 6 nút = 2 hàng (180–286). Đi nhóm 7 nút = 3 hàng, hàng thứ ba (288–336) **đè lên** lời báo khẩn (bắt đầu ở 292) (tính ra).
- Thẻ nơi sắp tới, tụt lại, bạn ngã: dồn vào cột 134 px bên trái.
- Dòng phím bàn phím vẫn hiện dù máy không có bàn phím.
- Ngang (cao khoảng 390 px): **không có quy tắc riêng** cho màn lái. Bản đồ nhỏ (22–244) và bảng đồng hồ (cao hơn 240, cách đáy 65) đè lên nhau (tính ra). Khung chat thì có quy tắc riêng cho màn thấp.
- Chạm giữ 400 ms để xem số của vòng chỉ số.
- Không có nút lái, ga, phanh.

---

## 13. Điều bất ngờ mà người thiết kế phải biết

1. Không có nút lái cảm ứng. Trên điện thoại chỉ tự lái mới chạy được, mà nút tự lái mặc định bị giấu; ở độ khó “Thật” thì không chạy được.
2. Số của bốn vòng chỉ số chỉ thấy khi rê chuột hoặc chạm giữ.
3. Màn lái không cho biết: điểm dừng lớn kế tiếp và còn bao xa, tổng quãng đường, mùa, ngày thứ mấy, tên xe, độ khó, tên đường, bước nhiệm vụ đang làm.
4. Km là vị trí trên đoạn đường đang đi: chạy ngược thì giảm, sang nhánh thì nhảy số.
5. Hai nút đều ghi “Nhấn E để ghé” nhưng E chỉ mở nút thứ nhất. Người ngồi sau thấy “Nhấn E để ghé Yên Minh” trong khi E có thể mở cây xăng bên cạnh.
6. “Gọi người tiếp xăng” và “Đóng” của thông báo nhiệm vụ không có phím. Phím Tab lại mở balo.
7. Mở bất kỳ bảng nào (☰, balo, bản đồ, sổ…) là xe về 0 và tự lái tắt, không có lời nào.
8. Tự lái đưa tới điểm dừng xong thì xe bị giữ phanh mãi, còn lời giải thích chỉ hiện 4 giây.
9. “Xe gặp sự cố!” không bao giờ nói lỗi gì. Thẻ sự kiện mô tả lỗi chỉ mở một lần mỗi loại lỗi trong cả chuyến.
10. Không có lời nào khi: xăng sắp hết, đói, khát, tay lái lắc vì mệt, chạy ngoài đường, tới ngã ba, hết đường, trời sắp tối, thời tiết đổi, được dấu hộ chiếu (chỉ có tiếng).
11. Nút 📸 biến mất (không mờ) khi game đứng lại nên hàng nút xô lệch.
12. Ở Thư giãn xăng dừng ở 0,4 L: vòng xăng đỏ nhấp nháy mãi mà không sao.
13. Ban đêm vẫn ghi “☀️ Trời quang”; giao diện không đổi màu theo đêm, mưa, sương.
14. Dòng “Đã dùng thời tiết thật” ở lại suốt chuyến.
15. Dòng FPS, số đoạn đường, số ô địa hình đang hiện cho người chơi.
16. Biển của điểm dừng lớn mang hình cái giường; màu biển khác màu chấm trên bản đồ; “Cột cờ Lũng Cú” và “Du Già” không có chấm trên bản đồ.
17. Hộp chọn xe khách ghi “Esc để chờ thêm” nhưng Esc không làm gì.
18. Các nút ghim hiện hai hộp tên chồng nhau; ☰ 📣 👋 thì chỉ có hộp của trình duyệt.
19. Ở Thật, nút 🛵 vẫn sáng; bấm lần đầu có lời báo, các lần sau im lặng.
20. Dấu thập phân lẫn lộn: “28.49 km” và “Quán ăn · km 97.2” dùng dấu chấm, “3,0 km” dùng dấu phẩy.
21. Người đi bộ và người ngồi sau vẫn thấy đồng hồ tốc độ, vòng xăng.
22. Không có mục kết thúc chuyến hay về màn đầu trong ☰.
23. Chat, bảng nhạc, hộp hỏi xuống xe, thông báo nhiệm vụ **không** làm game đứng lại; ☰, bản đồ, sổ, balo thì có.
24. Rơi vực lần hai ở Thật vẫn ghi “Đã trả: 0 đ” rồi mới hết chuyến.
25. Tên quán lấy nguyên từ bản đồ mở: lẫn tiếng Anh, thiếu dấu, dài tới 50 ký tự; 98 trong 267 nơi không có tên.

---

## 14. Chưa rõ

- Điện thoại nằm ngang: tôi chỉ suy ra chỗ đè nhau từ số trong mã, không có ảnh chụp màn lái nằm ngang.
- Khung chat, nhạc đầy đủ, chụp ảnh, menu nơi ghé, thẻ sự kiện, balo, sổ nhiệm vụ, bản đồ lớn, tổng kết: ở đây chỉ ghi phần đụng tới màn lái; chi tiết thuộc các phần kiểm kê khác.
