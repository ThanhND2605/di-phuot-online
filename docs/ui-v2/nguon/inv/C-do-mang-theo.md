# C. Đồ mang theo: mọi thứ người chơi MỞ RA trong chuyến đi

Kiểm kê giao diện ĐANG CÓ của "Phượt Chibi" (bản sao code trong scratchpad). Chỉ mô tả, không đề xuất thiết kế mới.

**Cách đọc**

- Chữ trong "ngoặc kép" là chữ thật, chép nguyên từ file tiếng Việt. `{…}` là chỗ game điền vào.
- **[ẩn]** = chữ chỉ hiện trong chú thích khi rê chuột, hoặc chỉ dành cho máy đọc màn hình. Không vẽ thành chữ cố định trên màn.
- `tệp:dòng` chỉ để tra lại, người thiết kế không cần đọc. Đường dẫn tính từ `apps/web/src/` nếu không ghi khác.
- "chưa rõ" = code hoặc ảnh chụp không nói chắc được.
- Mỗi màn có đủ 8 mục. Các trạng thái được đánh số để đếm.
- Ảnh chụp cũ và code có chỗ lệch nhau (ví dụ ảnh Cài đặt và Bản đồ lớn cũ chưa có nút 📣, 👋). Khi lệch, ghi chú này theo code.

---

## 0. Luật chung cần biết trước khi vẽ

#### 0.1 Mở cái gì thì game dừng?

| Mở ra | Xe của mình | Đồng hồ, xăng, thể lực, độ no, nước | Tự lái | Bạn trong nhóm thấy |
|---|---|---|---|---|
| Menu hành trình, Cài đặt | về 0 km/h ngay lập tức | đứng yên | tắt, không có câu báo nào | chỉ thấy xe đứng yên, không có trạng thái nào |
| Bản đồ lớn | về 0 km/h ngay | đứng yên | tắt, không báo | chỉ thấy xe đứng yên, không có trạng thái nào |
| Sổ nhiệm vụ, tab Kỷ vật | về 0 km/h ngay | đứng yên | tắt, không báo | chỉ thấy xe đứng yên, không có trạng thái nào |
| Balo | về 0 km/h ngay | đứng yên | tắt, không báo | trạng thái "Đang bận" |
| **Nhạc** | **không dừng**, và **không lái được** khi con trỏ bàn phím còn ở trong bảng (lúc mở là ở trong bảng): xe trôi chậm dần, hoặc chạy tiếp nếu đang tự lái | **vẫn chạy** | **vẫn chạy** | thấy xe chạy như thường |
| **Chat** | **không dừng**, và **không lái được** khi con trỏ ở ô nhập (lúc mở là ở ô nhập): như Nhạc | **vẫn chạy** | **vẫn chạy** | thấy xe chạy như thường |

- Đóng lại: xe đứng yên, người chơi phải lên ga lại; tự lái phải bật lại bằng L.
- Người ngồi sau (hai người một xe): mở Menu, Bản đồ, Sổ hay Balo chỉ dừng đồng hồ và chỉ số của riêng người đó. Xe vẫn chạy theo người lái (`world/World.tsx:533`).
- Bạn trong nhóm không bao giờ bị dừng theo.
- Khi bảng Nhạc đang mở, các phím N, J, B, Enter, H, V cũng không có tác dụng; chỉ còn M và Esc để đóng. Khi cửa sổ chat mở mà con trỏ KHÔNG ở ô nhập thì phím lái và các phím mở bảng dùng lại bình thường.
- Nguồn: `ride/sim-session.ts:1148-1193`, `hud/MusicPanel.tsx:78-95`, `hud/ChatPanel.tsx:199-216`.

#### 0.2 Cái gì mở chồng lên cái gì?

- Mỗi lúc chỉ mở được MỘT trong bốn: Menu hành trình, Bản đồ lớn, Sổ nhiệm vụ, Balo.
- **Nhạc (phím M)** mở đè lên được: Balo, Sổ nhiệm vụ, menu điểm dừng, thẻ sự kiện. Không mở được khi: đang mở Menu hành trình hoặc Bản đồ lớn; đang gõ chữ; đang chụp ảnh; đang xem cảnh ngắn; đang chơi mini game; chuyến đã kết thúc.
- **Chat (phím Enter)** không mở được khi: đang ở màn chuẩn bị, menu điểm dừng, thẻ sự kiện, Balo, chụp ảnh, chuyến đã kết thúc, có bất kỳ hộp thoại nào đang mở (kể cả Nhạc), hoặc con trỏ bàn phím đang đứng ở một nút hay ô nhập.
- **Cửa sổ chat đã mở sẵn thì không tự đóng.** Nó còn nguyên khi mở menu điểm dừng, thẻ sự kiện, Balo (nằm dưới lớp phủ tối), và còn cả trong chế độ chụp ảnh lẫn mini game dù hàng nút ghim lúc đó đã biến mất. Chỉ mất khi xem cảnh ngắn và khi chuyến kết thúc. Tin nổi 4 giây cũng theo luật này (`hud/Hud.tsx:899`).
- **Khung YouTube** (đang phát YouTube) còn hiện trong mini game, trong khi bảng Nhạc và viên "đang phát" đều ẩn. Khung chỉ ẩn khi chụp ảnh, xem cảnh ngắn và khi chuyến kết thúc (`hud/MusicPanel.tsx:313-324`).
- Thứ tự lớp đang dùng, từ dưới lên: chat → balo, sổ, menu điểm dừng (lớp phủ 5) → bảng Nhạc (6) → khung YouTube (20) → Menu hành trình (60) → thông báo nhiệm vụ nổi (80) → Bản đồ lớn (150).

#### 0.3 Bảng phím của phạm vi này

| Phím | Việc | Phím đóng |
|---|---|---|
| (không có phím) | Mở Menu hành trình bằng nút ☰ | Esc |
| N | Bản đồ lớn | N, Esc |
| B, hoặc Tab khi không có gì đang được chọn | Balo | B, Esc |
| J | Sổ nhiệm vụ | J, Esc |
| M | Nhạc | M, Esc |
| Enter | Chat nhóm (chỉ khi đi nhóm) | Esc |
| P | Chụp ảnh (màn này thuộc phạm vi khác) | |
| L | Bật, tắt tự lái | L |
| H | Bóp còi | |
| V | Vẫy tay | |

#### 0.4 Vẻ ngoài đang dùng (sẽ bị thay)

Nền bảng kem `#fff9eb`, viền 3px `#d2b99d`, bo góc 26px, chữ `#51443c`, phông Nunito, nhấn cam đất `#b9613b`, mục đang chọn nền `#dceacb` viền `#7d946b`, số đếm nền `#a45138` chữ kem, lớp phủ sau hộp thoại `#51443c65`. Mốc màn hẹp: 600px; bảng Nhạc còn có mốc 1000px. Ảnh chụp có ở các cỡ 1280×720, 1440×900, 390×844.

---

## 1. Hàng nút ghim, menu và cài đặt

### 1.1 Nút mở menu ☰ (`HudMenu`, nút mở)

- **Khi nào hiện / đóng:** Luôn là nút đầu tiên của hàng ghim. Ẩn cùng cả hàng ghim khi: đang ở màn chuẩn bị, chụp ảnh, xem cảnh ngắn, chơi mini game, chuyến đã kết thúc. Không có phím tắt, chỉ bấm hoặc chạm.
- **Chữ thật:** Chỉ có ký hiệu "☰". [ẩn] "Menu hành trình".
- **Dữ liệu hiện ra:** Số tin chat chưa đọc (số nguyên từ 1, không có mức trần), nền đỏ đất, góc trên phải. Số này CHỈ hiện ở ☰ khi người chơi đã bỏ ghim nút Chat; nếu Chat còn ghim thì số nằm trên nút 💬.
- **Việc người chơi làm được:** Bấm → mở Menu hành trình. Không tốn gì, nhưng xe dừng ngay và tự lái tắt. Không bao giờ bị mờ.
- **Trạng thái:** (1) bình thường; (2) có số chưa đọc (chỉ khi đi nhóm và đã bỏ ghim Chat); (3) menu đang mở. Đi một mình: không có trạng thái 2. Hai người một xe và các độ khó: không khác.
- **Ưu tiên:** Phụ. Phải luôn tìm thấy được, vì đây là đường duy nhất vào Cài đặt. Số chưa đọc cần thấy ngay.
- **Ràng buộc cho người thiết kế:** Ô 48×48px, vùng chạm tối thiểu 44px. Số chưa đọc có thể lên 2 đến 3 chữ số.
- **Chỗ dở hiện nay:** Không có phím, trong khi mọi nút cạnh nó đều có chữ phím ở góc.

### 1.2 Hàng nút ghim (`HudPin`, `HornButton`, `WaveButton`, khối `.hud-pinbar`)

- **Khi nào hiện / đóng:** Hiện suốt lúc lái. Ẩn khi: màn chuẩn bị, chụp ảnh, cảnh ngắn, mini game, chuyến kết thúc. Người chơi thêm hoặc bớt nút ở Cài đặt.
- **Chữ thật:** Trên nút chỉ có hình và chữ phím nhỏ. [ẩn] chú thích khi rê chuột hoặc khi nút được chọn bằng bàn phím: "🗺️ Bản đồ (N)", "🎒 Balo (B)", "📸 Chụp ảnh (P)", "🎵 Nhạc (M)", "💬 Chat nhóm (Enter)", "🛵 Tự lái (L)", "📜 Sổ nhiệm vụ (J)", "Bóp còi (H)", "Vẫy tay (V)".
- **Dữ liệu hiện ra:** Số việc đang nhận trên 📜 (1 đến 3, bằng 0 thì ẩn); số tin chưa đọc trên 💬 (từ 1, không trần).
- **Việc người chơi làm được:** Bấm nút hoặc phím để mở. 📣 và 👋 gửi tín hiệu ngay, không tốn gì, và cùng một luật nghỉ: bấm đủ 3 lần trong 5 giây thì nút mờ cho tới khi hồi; hai nút đếm riêng (`packages/shared/src/group/horn.ts:5`, `ride/wave-client.ts:12`). Không có câu nào giải thích vì sao nút mờ.
- **Trạng thái:** (1) bình thường; (2) đang bật, nền xanh nhạt (chỉ 🛵 khi tự lái chạy); (3) mờ 60%: khi đang mở Menu, Bản đồ lớn hay Sổ thì 🎒, 📣, 👋 mờ, các nút khác vẫn sáng (thấy rõ trong ảnh chụp menu, sau lớp phủ); (4) 📸 biến mất hẳn khi đang mở balo, menu điểm dừng, sự kiện, ngã xe, cứu hộ; 🗺️, 🛵, 📜 thì mờ trong các lúc đó; (5) nút vừa bấm (📣, 👋) sáng lên 0,18 giây; (6) đang hồi sau khi bấm quá nhiều; (7) có số đếm. Đi một mình: không có 💬. Đi nhóm: có 💬, đứng sau 🛵 và trước 📜, và nút này biến mất khi cửa sổ chat đang mở. Người ngồi sau: không có 🛵. Người đang đi bộ vì lạc xe: không có 🛵, còn 📣 và 👋 luôn mờ. Độ khó "Thật": nút 🛵 vẫn bấm được nhưng chỉ hiện câu "Tự lái không có ở độ khó Thật".
- **Ưu tiên:** Phụ khi đang chạy, nên nhỏ và nằm mép. Nổi nhất phải là các số đếm và trạng thái tự lái đang bật. Có thể ẩn: chữ phím khi chơi bằng cảm ứng.
- **Ràng buộc cho người thiết kế:** Thứ tự nhìn thấy, cố định: ☰, 🎒, 📣, 👋, rồi các nút đã ghim theo thứ tự 🗺️ 📸 🎵 🛵 💬, cuối cùng 📜 (khác thứ tự trong menu). Mặc định ghim 4 nút: 🎒 📸 🎵 💬. 📣 và 👋 luôn có, không bỏ ghim được, không nằm trong menu. Nhiều nhất 10 nút khi đi nhóm và ghim hết, ít nhất 3 nút (☰ 📣 👋). Nút 48×48px, hình 23px, chữ phím 10px. Máy tính: cách đỉnh 180px, mép phải 24px, khoảng cách 8px. Điện thoại: rộng 156px, tức 3 nút mỗi hàng, nên nhiều nhất 4 hàng. Chữ phím dài nhất là "Enter". Khi khung YouTube đang hiện, cả hàng lùi vào, cách mép phải 254px thay vì 24px (điện thoại: chuyển hẳn sang mép trái, 2 nút mỗi hàng).
- **Chỗ dở hiện nay:** Hình emoji mỗi máy một kiểu; các nút giống hệt nhau nên khó nhận ra nhanh. Chữ "Enter" tràn gần hết chiều ngang nút. Trên điện thoại, hàng nút chiếm góc phải và đụng thẻ báo điểm sắp tới.

### 1.3 Menu hành trình (`HudMenu`, màn `menu`)

- **Khi nào hiện / đóng:** Mở bằng nút ☰. Đóng bằng Esc hoặc nút "Đóng". Bấm ra ngoài KHÔNG đóng. Bấm một dòng thì menu đóng rồi mới làm việc đó. Mọi phím khác bị chặn khi menu mở (bấm N không mở bản đồ).
- **Chữ thật:** Tiêu đề "Menu hành trình"; nút "Đóng"; các dòng "Bản đồ", "Balo", "Chụp ảnh", "Nhạc", "Chat nhóm", "Tự lái", "Sổ nhiệm vụ"; nút cuối "⚙ Cài đặt".
- **Dữ liệu hiện ra:** Mỗi dòng: hình, tên, chữ phím bên phải. Số đỏ ở "Chat nhóm" (tin chưa đọc) và "Sổ nhiệm vụ" (việc đang nhận, 1 đến 3). Bảng đầy đủ ở dưới.
- **Việc người chơi làm được:** Xem bảng dưới. Mở menu không tốn tiền hay thời gian trong game.
- **Trạng thái:** (1) đi một mình: 6 dòng, không có "Chat nhóm"; (2) đi nhóm: 7 dòng; (3) người ngồi sau hoặc đi bộ (luôn là đi nhóm): bớt "Tự lái", còn 6 dòng; (4) dòng mờ 60% khi việc đó chưa làm được, không có chữ giải thích; (5) có số đếm; (6) độ khó "Thật": "Tự lái" vẫn sáng, bấm vào thì menu đóng và hiện câu "Tự lái không có ở độ khó Thật" trong 4 giây. Các độ khó khác: không khác nhau.
- **Ưu tiên:** Trước hết là danh sách việc và phím của nó (menu cũng là chỗ dạy phím). Số đếm đứng thứ hai. "Cài đặt" ít dùng, để cuối. Có thể ẩn: chữ phím khi chơi bằng cảm ứng.
- **Ràng buộc cho người thiết kế:** Hộp rộng 360px, cao tối đa bằng màn trừ 32px rồi cuộn. Nhiều nhất 7 dòng + 1 nút. Tên dài nhất 11 ký tự ("Sổ nhiệm vụ"); chữ phím dài nhất "Enter". Dòng cao tối thiểu 44px. Con trỏ bàn phím đứng sẵn ở "Đóng"; Tab đi vòng trong hộp. Game dừng. Vì mở menu đã làm tắt tự lái, dòng "Tự lái" không bao giờ thấy ở trạng thái đang bật: bấm vào luôn là BẬT.
- **Chỗ dở hiện nay:** Bảy dòng cùng cỡ, cùng màu, không có nhóm. Nút "Đóng" có viền chọn đậm nên nổi hơn cả nội dung. Không có lối "chơi lại", "về màn đầu" hay "lưu và thoát" trong menu này.

#### Bảng các dòng của Menu hành trình

| Thứ tự | Hình | Tên | Phím | Số đếm | Khi nào mờ hoặc ẩn |
|---|---|---|---|---|---|
| 1 | 🗺️ | Bản đồ | N | | mờ khi đang bận việc khác (*) |
| 2 | 🎒 | Balo | B | | mờ khi đang bận việc khác (*) |
| 3 | 📸 | Chụp ảnh | P | | mờ khi đang bận việc khác (*) |
| 4 | 🎵 | Nhạc | M | | không bao giờ mờ |
| 5 | 💬 | Chat nhóm | Enter | tin chưa đọc | chỉ có khi đi nhóm và nhóm đã xuất phát |
| 6 | 🛵 | Tự lái | L | | ẩn với người ngồi sau và người đi bộ; mờ khi đang bận (*) |
| 7 | 📜 | Sổ nhiệm vụ | J | việc đang nhận (1 đến 3) | mờ khi đang bận việc khác (*) |
| cuối | ⚙ | Cài đặt | (không) | | không bao giờ mờ |

(*) "Đang bận" = đang mở balo, menu điểm dừng, thẻ sự kiện, bảng chọn đi xe khách; đang ngã xe, được cứu hộ, xem cảnh ngắn, chụp ảnh; chuyến đã kết thúc. Trong thực tế lúc đó lớp phủ che hàng nút, nên trạng thái mờ trong menu rất hiếm khi thấy.

### 1.4 Cài đặt (`HudMenu`, màn `settings`)

- **Khi nào hiện / đóng:** Bấm "⚙ Cài đặt" trong Menu hành trình. Đóng bằng Esc hoặc "Đóng"; cả hai đóng hẳn, không quay về menu. Không có nút lùi.
- **Chữ thật:** Tiêu đề "Cài đặt"; "Đóng"; nhóm "Âm thanh" với "Xe và thiên nhiên", "Hiệu ứng"; câu "Ghim nút thường dùng lên màn hình"; các dòng ghim cùng tên như menu; nút "Khôi phục mặc định"; "Ngôn ngữ" với hai lựa chọn "Tiếng Việt", "English".
- **Dữ liệu hiện ra:** Hai thanh trượt 0 đến 100% (bước 1%, không hiện con số), các ô chọn ghim, ngôn ngữ đang dùng. Giá trị ở bảng dưới.
- **Việc người chơi làm được:** Kéo thanh âm lượng (nghe thay đổi ngay); bật tắt từng nút ghim (thấy ngay sau lớp phủ); "Khôi phục mặc định" trả RIÊNG phần ghim về 🎒 📸 🎵 💬, không hỏi lại, không đụng âm lượng hay ngôn ngữ; đổi ngôn ngữ có hiệu lực ngay. Mọi thứ lưu trên máy này.
- **Trạng thái:** (1) đi một mình: 6 ô ghim; (2) đi nhóm: 7 ô (thêm "Chat nhóm"); (3) người ngồi sau hoặc đi bộ (luôn là đi nhóm): bớt "Tự lái", còn 6 ô; (4) thanh trượt đang được chọn bằng bàn phím; (5) máy không cho lưu (duyệt riêng tư): vẫn đổi được trong phiên này, không có câu báo. Độ khó: không khác.
- **Ưu tiên:** Âm lượng trước, ghim nút thứ hai, ngôn ngữ cuối. Có thể ẩn: phần ghim nút và ngôn ngữ, vì ít khi đổi.
- **Ràng buộc cho người thiết kế:** Cùng khung 360px với menu. Câu dài nhất "Ghim nút thường dùng lên màn hình" (33 ký tự). Dòng ghim cao 52px, ô chọn 22px. Ở 1280×720 nội dung đã dài hơn màn và phải cuộn: "Khôi phục mặc định" bị cắt nửa, "Ngôn ngữ" nằm dưới mép. Game dừng.
- **Chỗ dở hiện nay:** Không có nút lùi về menu; không thấy phần trăm âm lượng, không có nút tắt tiếng; âm lượng nhạc không nằm ở đây mà ở bảng Nhạc, và không có câu nào chỉ đường.

#### Bảng cài đặt

| Mục | Kiểu | Mặc định | Khoảng | Điều khiển cái gì |
|---|---|---|---|---|
| Xe và thiên nhiên | thanh trượt | 70% | 0 đến 100% | tiếng máy, phanh, sỏi, gió, mưa, ve, suối, gà, dế, khèn, tiếng ngã |
| Hiệu ứng | thanh trượt | 80% | 0 đến 100% | còi, đổ xăng, đóng dấu, nhiệm vụ, chụp ảnh |
| Ghim: Bản đồ | bật/tắt | tắt | | nút 🗺️ trên màn |
| Ghim: Balo | bật/tắt | bật | | nút 🎒 |
| Ghim: Chụp ảnh | bật/tắt | bật | | nút 📸 |
| Ghim: Nhạc | bật/tắt | bật | | nút 🎵 (bỏ ghim không tắt nhạc) |
| Ghim: Chat nhóm | bật/tắt | bật | | nút 💬; bỏ ghim thì số chưa đọc chuyển sang ☰ |
| Ghim: Tự lái | bật/tắt | tắt | | nút 🛵 |
| Ghim: Sổ nhiệm vụ | bật/tắt | tắt | | nút 📜 |
| Ngôn ngữ | danh sách chọn | Tiếng Việt | 2 lựa chọn | toàn bộ chữ trong game |

Âm lượng nhạc (mặc định 60%) nằm ở bảng Nhạc, xem 6.6.

---

## 2. Balo

### 2.1 Balo (`BackpackPanel`)

- **Khi nào hiện / đóng:** Mở bằng B, bằng Tab (khi không có nút hay ô nào đang được chọn), nút 🎒, hoặc dòng "Balo" trong menu. Không mở được khi: màn chuẩn bị, menu điểm dừng, thẻ sự kiện, chọn đi xe khách, chụp ảnh, cảnh ngắn, ngã xe, cứu hộ, đang mở hộp thoại khác, hoặc đang gõ chữ. Đóng bằng B, Esc, "Đóng". Bấm ra ngoài không đóng.
- **Chữ thật:** Tiêu đề "🎒 Balo"; "Đóng"; "Thể tích" + "{x,x} / 40 L"; "Cân nặng" + "{x,x} / 15 kg"; mỗi dòng "{hình} {tên} × {số lượng}"; nút "Dùng"; chữ nhỏ "Tự động có tác dụng khi mang theo"; khi trống "Balo đang trống." (Số thập phân hiện nay viết bằng dấu chấm, ví dụ "3.5 / 40 L".)
- **Dữ liệu hiện ra:** Hai thanh đầy: thể tích 0 đến 40 L, cân nặng 0 đến 15 kg, một chữ số thập phân. Danh sách món đang có, thứ tự cố định như bảng 2.A. Ví dụ thật trong ảnh chụp: "3.5 / 40 L", "2.1 / 15 kg".
- **Việc người chơi làm được:** "Dùng" với 6 món tiêu hao: mất 1 món, có tác dụng ngay, không tốn giờ trong game, game vẫn dừng. 4 món còn lại không có nút. KHÔNG bỏ đồ ra được, không chia cho bạn, không bán: chỉ có thể bớt bằng cách dùng. Cũng không mua thêm được, vì trong chuyến không có cửa hàng nào bán đồ balo. Ngoại lệ: trò giã bánh dày cho thêm 1 món, cất ở mục Lương khô.
- **Trạng thái:** (1) có đồ; (2) trống; (3) vừa bấm "Dùng", có dòng kết quả (xem 2.2); (4) món thụ động, không có nút; (5) món dùng được. Nút "Dùng" KHÔNG bao giờ mờ, kể cả khi dùng là phí (nước đang 100%, xe không hỏng). Đi một mình và đi nhóm giống nhau, nhưng đi nhóm thì bạn thấy mình "Đang bận". Hai người một xe: mỗi người có balo riêng; cân nặng của cả hai cộng vào xe. Độ khó: giao diện không khác, nhưng ở "Thư giãn" xe không hỏng và xăng không cạn hẳn nên bộ vá săm, bộ dụng cụ, can xăng gần như vô dụng.
- **Ưu tiên:** Thấy đầu tiên: món đang CẦN lúc này (khát thì nước, thủng săm thì bộ vá). Thứ hai: còn bao nhiêu. Hai thanh thể tích và cân nặng là phụ, vì trong chuyến không mua thêm đồ được. Có thể ẩn: hai thanh đó và các món thụ động.
- **Ràng buộc cho người thiết kế:** Nhiều nhất 10 loại món, 23 món. Tên dài nhất "Túi cứu thương" (14 ký tự). Mang đủ mọi món là 34 L nhưng 20,3 kg, nên cân nặng chạm trần trước (15 kg). Số lượng mỗi loại 1 đến 5. Khung rộng nhất 420px. Dùng "Túi cứu thương" sẽ có một cảnh ngắn sơ cứu, nhưng cảnh chỉ chạy SAU KHI đóng balo.
- **Chỗ dở hiện nay:** Mỗi món chiếm một thẻ cao với nút "Dùng" rộng hết khung, nên danh sách dài và phải cuộn. Không món nào ghi tác dụng, nặng bao nhiêu hay khi nào cần. Con số cân nặng không tính hàng nhiệm vụ đang chở, dù hàng nhỏ vẫn chiếm chỗ balo; khi balo hết chỗ, menu điểm dừng nói "Bạn hãy bớt đồ trong balo." trong khi ở balo chỉ có thể dùng bớt chứ không bỏ ra được.

### 2.2 Dòng báo kết quả sau khi bấm "Dùng" (`BackpackPanel`, `toast`)

- **Khi nào hiện / đóng:** Hiện ngay sau mỗi lần bấm "Dùng", tự mất sau 3,5 giây, hoặc bị câu mới thay.
- **Chữ thật:** "Đã hoàn tất!"; "Bình xăng đã đầy."; "Xe không có lỗi cần sửa."; "Không có đồ này trong balo."; và "Đồ này có tác dụng thụ động." (có trong code nhưng thực tế không thể xảy ra, vì món thụ động không có nút).
- **Dữ liệu hiện ra:** Không có con số. Không nói hồi được bao nhiêu.
- **Việc người chơi làm được:** Không có. Chỉ đọc.
- **Trạng thái:** (1) xong; (2) bình đã đầy, món KHÔNG bị mất; (3) xe không có lỗi, món KHÔNG bị mất; (4) không có món này (hiếm). Đi một mình, đi nhóm, hai người một xe, độ khó: không khác.
- **Ưu tiên:** Cần thấy ngay cạnh chỗ vừa bấm.
- **Ràng buộc cho người thiết kế:** Câu dài nhất 27 ký tự ("Không có đồ này trong balo."). Mỗi lúc một câu.
- **Chỗ dở hiện nay:** Dòng chữ nằm cuối danh sách, dưới món cuối cùng. Nếu danh sách dài thì câu báo nằm ngoài khung nhìn. "Đã hoàn tất!" không cho biết đã được gì.

#### Bảng 2.A Mười món đồ balo

| Hình | Tên | Giá lúc chuẩn bị | Thể tích | Nặng | Tối đa | Kiểu | Tác dụng thật | Dùng được khi nào |
|---|---|---|---|---|---|---|---|---|
| ☔ | Áo mưa bộ | 60.000 đ | 2 L | 0,5 kg | 1 | thụ động | Khi mưa: thể lực không bị hao thêm (không có áo thì hao gấp 1,5) | Tự chạy khi mưa. Còn mở lựa chọn "Mặc áo mưa" ở sự kiện mưa (không có thì "Đội mưa đi tiếp", mất 10 thể lực) |
| 🛞 | Bộ vá săm | 80.000 đ | 1 L | 0,6 kg | 3 | dùng, mất 1 | Vá xong săm thủng, độ bền lốp về ít nhất 50% | Chỉ khi săm đang thủng; không thì "Xe không có lỗi cần sửa." Ở thẻ sự kiện: "Tự vá săm" (20 phút) |
| 🔧 | Bộ dụng cụ | 150.000 đ | 2 L | 1,5 kg | 2 | dùng, mất 1 | Sửa xích tuột trước, nếu không thì sửa phanh; độ bền phần đó về ít nhất 50% | Chỉ khi xích tuột hoặc phanh yếu. KHÔNG sửa được máy nóng và săm. Ở thẻ sự kiện: "Tự nối xích" (30 phút), "Chỉnh phanh" (10 phút) |
| ⛽ | Can xăng 1 L | 45.000 đ | 1,5 L | 1,2 kg | 3 | dùng, mất 1 | Thêm 1 L xăng (bình 4 L) | Khi bình chưa đầy; đầy thì "Bình xăng đã đầy." |
| 💧 | Nước 1,5 L | 15.000 đ | 1,5 L | 1,6 kg | 4 | dùng, mất 1 | +40 nước (thang 100) | Lúc nào cũng dùng được, đang đầy thì phí |
| 🍙 | Lương khô | 30.000 đ | 1 L | 0,4 kg | 5 | dùng, mất 1 | +25 độ no, +5 thể lực | Lúc nào cũng dùng được. Bánh dày thưởng từ trò giã bánh cũng nằm ở đây |
| 🧥 | Áo ấm | 250.000 đ | 6 L | 1,2 kg | 1 | thụ động | CHỈ mở lựa chọn "Mặc áo ấm chờ sương tan" (45 phút, +5 thể lực) ở sự kiện sương Mã Pí Lèng. Không giảm hao thể lực vì lạnh | Ở thẻ sự kiện |
| 🩹 | Túi cứu thương | 70.000 đ | 1 L | 0,3 kg | 2 | dùng, mất 1 | Chấn thương nhẹ đi một bậc (nặng → thường → khỏi), +15 thể lực | Lúc nào cũng dùng được, kể cả khi không bị thương |
| 🔋 | Sạc dự phòng | 200.000 đ | 0,5 L | 0,4 kg | 1 | thụ động | CHỈ mở lựa chọn "Mở bản đồ điện thoại" ở sự kiện lạc đường (đỡ mất 15 phút) | Ở thẻ sự kiện |
| 📷 | Máy ảnh | 0 đ | 1 L | 0,8 kg | 1 | thụ động | CHỈ mở lựa chọn "Chụp ảnh cùng" và "Xin phép chụp ảnh mùa gặt" (mỗi lần +5 thể lực). KHÔNG cần cho chế độ chụp ảnh (P) | Ở thẻ sự kiện |

#### Bảng 2.B Số liệu quanh balo

| Điều | Số thật |
|---|---|
| Giới hạn balo | 40 L, 15 kg (giống nhau ở mọi độ khó) |
| Mỗi kg mang theo (balo + hàng nhiệm vụ) | tốn thêm 0,5% xăng |
| Hai người một xe | người lái chịu cân nặng balo của cả hai |
| Trần thể lực khi khoẻ / chấn thương / chấn thương nặng | 100 / 70 / 40 |
| Tốc độ tối đa khi chấn thương / chấn thương nặng | 45 / 25 km/h |
| Tốc độ tối đa khi săm thủng / máy nóng / xích tuột hoặc hết xăng | 10 / 25 / 4 km/h (dắt xe) |
| Phanh yếu | lực phanh còn một nửa |
| Giá sửa ở tiệm (để so với đồ tự sửa) | săm 50.000 đ, phanh 120.000 đ, xích 150.000 đ, máy 100.000 đ |
| Xăng ở cây xăng | 25.000 đ mỗi lít |
| Tiền lúc xuất phát: Thư giãn / Phượt thủ / Thật | 3.000.000 đ / 2.000.000 đ / 1.500.000 đ |

---

## 3. Sổ nhiệm vụ

### 3.1 Sổ nhiệm vụ, trang việc đang nhận (`QuestLogPanel`, tab `quests`)

- **Khi nào hiện / đóng:** Mở bằng J, nút 📜 (mặc định chưa ghim), hoặc dòng "Sổ nhiệm vụ" trong menu. Đóng bằng J, Esc, "Đóng". Nếu đang hỏi "Bạn muốn bỏ việc này?" thì Esc lần đầu chỉ huỷ câu hỏi. Mỗi lần mở đều về trang này, không nhớ trang trước.
- **Chữ thật:** Tiêu đề "📜 Sổ nhiệm vụ"; "Đóng"; hai tab "Sổ nhiệm vụ", "Kỷ vật"; khi trống "Tìm dấu ❗ tại điểm dừng để nghe lời nhờ."; trong thẻ: tên việc, người nhờ, các bước với "Đã xong: " hoặc "Đang làm: " đứng trước (bước chưa tới không có chữ gì đứng trước), "Tiền thưởng: {tiền}", "Đã gồm {tiền} thưởng xếp hàng khéo.", "Hàng bị ngã xe nên tiền thưởng còn một nửa (làm tròn lên nghìn đồng).", "Kỷ vật: {tên}", "Hàng đang chở" + tên từng kiện, nút "Bỏ việc"; cuối trang "Đã xong trong chuyến: {số}", "{số}/3 việc".
- **Dữ liệu hiện ra:** 0 đến 3 việc. Mỗi việc: 1 đến 4 bước; tiền thưởng 50.000 đ đến 200.000 đ; thưởng xếp hàng cố định 10.000 đ (chỉ có nếu đã thắng trò chằng hàng lúc nhận); 0 đến 2 kỷ vật; 0 đến 2 kiện hàng. Số việc đã xong trong chuyến: 0 đến 11, hoặc 12 vào mùa hoa tam giác mạch. Ví dụ thật trong ảnh chụp: "Cuốn vở cho lớp học", "Thầy Hùng", "Đang làm: Chở sách vở và bút màu lên Lũng Cú", "Tiền thưởng: 170.000 đ", "Đã gồm 10.000 đ thưởng xếp hàng khéo.", "Kỷ vật: Vòng tay chỉ màu", "Hai chồng sách vở", "Hộp bút màu".
- **Việc người chơi làm được:** Đọc; đổi tab; "Bỏ việc" (xem 3.2). KHÔNG nhận hay giao việc ở đây: nhận và giao ở menu điểm dừng. Không có nút xem việc trên bản đồ, không ghi nơi đến cách bao xa.
- **Trạng thái:** (1) chưa có việc; (2) một đến ba việc; (3) việc nhiều bước, có bước đã xong; (4) hàng đã bị ngã xe, thưởng còn một nửa; (5) có thưởng xếp hàng khéo; (6) việc không có hàng, không có mục "Hàng đang chở"; (7) việc không có kỷ vật; (8) đang hỏi lại khi bỏ việc. Sổ là của riêng từng người: đi nhóm và hai người một xe không khác về giao diện. Độ khó: không khác.
- **Ưu tiên:** Thấy đầu tiên: bước "Đang làm" của từng việc. Thứ hai: tên việc, tiền thưởng. Có thể thu gọn: bước đã xong, người nhờ, danh sách hàng.
- **Ràng buộc cho người thiết kế:** Tên việc dài nhất "Hạt giống tam giác mạch" (23 ký tự). Bước dài nhất "Ăn cháo ấu tẩu ở quán Hoa Cương, từ 18 giờ đến trước 23 giờ" (59). Người nhờ dài nhất "Cô Lan, làm bưu thiếp" (21). Tối đa 3 việc × 4 bước. Khung rộng nhất 640px, cao bằng màn trừ 24px rồi cuộn. Game dừng.
- **Chỗ dở hiện nay:** Mọi thứ là các dòng chữ cùng cỡ xếp dọc; bước đang làm không nổi hơn tiền thưởng. Việc có khung giờ (sáng 5 đến 8 giờ, chiều 17 đến 18 giờ, tối 18 đến 23 giờ) không báo lúc này đã đúng giờ chưa. Tab trùng tên với tiêu đề. Việc đã xong chỉ còn một con số, không xem lại được.

### 3.2 Hỏi lại khi bỏ việc (`QuestLogPanel`, `confirm`)

- **Khi nào hiện / đóng:** Bấm "Bỏ việc" thì câu hỏi thay chỗ nút đó, ngay trong thẻ. Đóng bằng "Giữ lại", Esc, hoặc đổi sang tab "Kỷ vật". Mỗi lúc chỉ một việc được hỏi.
- **Chữ thật:** "Bạn muốn bỏ việc này?"; "Đồng ý bỏ"; "Giữ lại".
- **Dữ liệu hiện ra:** Không có con số. Không nói bỏ việc thì mất gì.
- **Việc người chơi làm được:** "Đồng ý bỏ": việc biến mất khỏi sổ, hàng biến mất khỏi xe và balo, lưu ngay. Không phạt tiền. Có thể nhận lại từ đầu ở nơi người nhờ. "Giữ lại": quay về như cũ.
- **Trạng thái:** (1) đang hỏi; (2) đã bỏ: thẻ biến mất, không có câu báo. Đi một mình, đi nhóm, hai người một xe, độ khó: không khác.
- **Ưu tiên:** Câu hỏi phải nổi hơn phần còn lại của thẻ. Lựa chọn an toàn là "Giữ lại" và con trỏ bàn phím đang đứng sẵn ở đó.
- **Ràng buộc cho người thiết kế:** Câu 21 ký tự, nút 9 và 7 ký tự. Phải nằm trong thẻ, không phải hộp thoại mới. Game dừng.
- **Chỗ dở hiện nay:** Hai nút trông giống hệt nhau. Không nói rõ hàng sẽ mất và việc sẽ quay về từ đầu.

#### Bảng 3.A Mười hai việc

| # | Tên | Người nhờ | Nơi nhờ | Các bước (chữ thật) | Hàng | Thưởng | Kỷ vật |
|---|---|---|---|---|---|---|---|
| 1 | Thư gửi lên cao nguyên | Anh Tuấn, bưu tá | TP Hà Giang | Mang túi thư tới Cổng trời Quản Bạ | Túi thư: 4 L, 2 kg | 60.000 đ | Sticker Km 0 |
| 2 | Mẻ mật ong đầu mùa | Cô Sinh, nuôi ong | Dốc Bắc Sum | Giao hũ mật ong cho quán ven đường gần Bạch Đích · Giao thùng mật ong ở Yên Minh | Hũ mật ong: 2 L, 2,5 kg · Thùng mật ong: 1 chỗ, 10 kg | 110.000 đ | |
| 3 | Núi đôi cho bà | Bà Mai | Cổng trời Quản Bạ | Chụp một tấm ảnh ở Cổng trời Quản Bạ | | 50.000 đ | Móc khoá quả còn |
| 4 | Cuốn vở cho lớp học | Thầy Hùng | Yên Minh | Chở sách vở và bút màu lên Lũng Cú | Hai chồng sách vở: 2 chỗ, 18 kg · Hộp bút màu: 2 L, 1 kg | 160.000 đ | Vòng tay chỉ màu |
| 5 | Chín khúc cua | Linh, hoạ sĩ trẻ | Yên Minh | Chụp Dốc Thẩm Mã từ 5 giờ đến trước 8 giờ sáng | | 80.000 đ | |
| 6 | Sợi lanh dệt dở | Chị Mỷ | Dinh thự họ Vương | Mang mấy cuộn sợi lanh tới Phố cổ Đồng Văn | Cuộn sợi lanh: 6 L, 2 kg | 80.000 đ | Khăn thổ cẩm |
| 7 | Bát cháo đêm phố cổ | Bác Thành | Phố cổ Đồng Văn | Ăn cháo ấu tẩu ở quán Hoa Cương, từ 18 giờ đến trước 23 giờ | | 70.000 đ | |
| 8 | Lá cờ trên đỉnh | Chú Páo | Cột cờ Lũng Cú | Chụp ảnh dáng dang tay ở Cột cờ Lũng Cú | | 60.000 đ | Sticker Cột cờ |
| 9 | Lời nhắn bên sông | Chị Hoa | Phố cổ Đồng Văn | Gặp người lái thuyền ở Mã Pí Lèng · Đi thuyền trên sông Nho Quế | | 180.000 đ | |
| 10 | Hoàng hôn Mã Pí Lèng | Cô Lan, làm bưu thiếp | Đèo Mã Pí Lèng | Chụp ảnh ở Mã Pí Lèng từ 17 giờ đến trước 18 giờ | | 90.000 đ | Khung ảnh hoàng hôn |
| 11 | Người trong tấm ảnh cũ | Bác Quân, thợ ảnh | Yên Minh | Hỏi thăm ở Phố cổ Đồng Văn · Hỏi thăm ở Mèo Vạc · Hỏi chủ quán trên đường về Du Già · Trao tấm ảnh cho cô giáo ở Du Già | | 200.000 đ | Khung ảnh cũ, Nón lá |
| 12 | Hạt giống tam giác mạch (chỉ mùa hoa tam giác mạch) | Bà Dính | Mèo Vạc | Giao túi hạt giống cho quán trên đường về Du Già · Giao bao hạt giống ở Du Già | Túi hạt giống: 2 L, 1,5 kg · Bao hạt giống: 1 chỗ, 15 kg | 150.000 đ | Hoa cài mũ |

- Hàng đo bằng lít (L) nằm trong balo. Hàng đo bằng "chỗ" chằng sau xe: đi một mình 3 chỗ và 40 kg; hai người một xe 1 chỗ và 15 kg.
- Hàng bị ngã xe: chỉ khi ngã nặng lúc đang chở. Thưởng (kể cả 10.000 đ xếp hàng) còn một nửa, làm tròn lên nghìn đồng. Ví dụ 170.000 đ còn 85.000 đ.
- Nhiều nhất 3 việc cùng lúc.
- Các câu từ chối nhận việc (ví dụ "Balo thiếu chỗ. Bạn hãy bớt đồ trong balo.") hiện ở menu điểm dừng, không hiện trong sổ.

---

## 4. Kỷ vật

### 4.1 Tab "Kỷ vật" trong sổ nhiệm vụ (`KeepsakeCabinet`)

- **Khi nào hiện / đóng:** Bấm tab "Kỷ vật" trong Sổ nhiệm vụ. Đây là lối DUY NHẤT để xem kỷ vật khi đang đi đường. Đóng cùng với sổ (J, Esc, "Đóng"), hoặc bấm tab "Sổ nhiệm vụ" để quay lại.
- **Chữ thật:** "Đã giữ {số}/9 kỷ vật"; khi chưa có gì: "Tủ còn trống. Ghé các điểm dừng, nghe lời nhờ và giúp một tay — mỗi kỷ vật sẽ nhắc bạn về một cuộc gặp."; tên sáu nhóm "Xe", "Balo", "Cổ tay", "Cổ", "Đầu", "Khung ảnh"; món chưa có: "Nhận từ nhiệm vụ “{tên việc}”"; món đã có: một câu chuyện ngắn; nút "Đeo" / "Tháo", riêng sticker là "Dán" / "Gỡ"; khung ảnh có chữ "Dùng khi chụp ảnh" thay cho nút.
- **Dữ liệu hiện ra:** Số đã giữ 0 đến 9. Mẫu số 9 chỉ đếm kỷ vật từ nhiệm vụ, KHÔNG đếm 4 món từ mini game. Mỗi món: hình vẽ nhỏ 120×90, tên, câu chữ, nút. Danh sách đầy đủ ở bảng 4.A.
- **Việc người chơi làm được:** Đeo, tháo, dán, gỡ: miễn phí, có hiệu lực ngay, bạn trong nhóm thấy ngay trên nhân vật. Mỗi vị trí Balo, Cổ tay, Cổ, Đầu chỉ đeo 1 món; đeo món khác cùng vị trí thì món cũ tự tháo ra, không hỏi, không báo. Xe dán tối đa 3 sticker (hiện chỉ có 2). Khung ảnh không đeo, chọn trong chế độ chụp ảnh. Món vừa nhận tự đeo nếu vị trí đó đang trống.
- **Trạng thái:** (1) tủ trống: vẫn hiện cả 6 nhóm với 9 món xám; (2) có vài món; (3) đủ 9/9; (4) món khoá: hình xám và câu "Nhận từ nhiệm vụ…"; (5) món đang giữ, chưa đeo; (6) món đang đeo; (7) khung ảnh, không có nút. Kỷ vật lưu trên máy này và giữ qua mọi chuyến. Đi một mình, đi nhóm, hai người một xe, độ khó: không khác.
- **Ưu tiên:** Thấy đầu tiên: món đã có và món đang đeo. Thứ hai: món còn thiếu và việc nào cho món đó. Câu chuyện là phần thưởng tinh thần, nên đọc được nhưng không cần to. Có thể ẩn: câu chuyện của món chưa chọn.
- **Ràng buộc cho người thiết kế:** Nhiều nhất 13 món (9 + 4 mini game) trong 7 khu. Tên dài nhất "Khung ảnh hoàng hôn" (19 ký tự). Câu chuyện dài nhất 65 ký tự. Câu khoá dài nhất "Nhận từ nhiệm vụ “Hạt giống tam giác mạch”" (42 ký tự). Trong sổ KHÔNG có nhân vật 3D để xem thử. Game dừng.
- **Chỗ dở hiện nay:** Một cột rất dài, mỗi lần chỉ thấy khoảng 3 trong 9 món. Nhóm nào cũng có tiêu đề riêng dù phần lớn chỉ có 1 đến 2 món. Món đang đeo chỉ khác ở chữ trên nút.

### 4.2 Khu "Kỷ vật mini game" (`KeepsakeCabinet`, `cabinet-mini-games`)

- **Khi nào hiện / đóng:** Chỉ hiện khi đã có ít nhất MỘT món từ mini game, nằm dưới cùng của tủ. Chưa có món nào thì cả khu vắng mặt.
- **Chữ thật:** "Kỷ vật mini game"; tên món "Khăn thổ cẩm chàm", "Quả còn Du Già", "Khèn nhỏ", "Chuông dê"; mỗi món một câu nguồn (bảng 4.A); nút "Đeo" / "Tháo".
- **Dữ liệu hiện ra:** 1 đến 4 món, chỉ những món đã có. Không có số đếm riêng.
- **Việc người chơi làm được:** Đeo, tháo như 4.1.
- **Trạng thái:** (1) không có món nào: cả khu ẩn; (2) có 1 đến 4 món; (3) món đang đeo. Món chưa có KHÔNG hiện dạng xám và không được nhắc tới ở đâu trong tủ. Đi một mình, đi nhóm, hai người một xe, độ khó: không khác.
- **Ưu tiên:** Ngang với món nhiệm vụ khi đã có.
- **Ràng buộc cho người thiết kế:** Ba món (Quả còn Du Già, Khèn nhỏ, Chuông dê) cùng tranh một chỗ Balo với Móc khoá quả còn: 4 món cho 1 chỗ. Khăn thổ cẩm chàm tranh chỗ Cổ với Khăn thổ cẩm. Tên dài nhất 17 ký tự, câu nguồn dài nhất 48 ký tự.
- **Chỗ dở hiện nay:** Khu này không ghi món đeo ở đâu, nên bấm "Đeo" có thể làm mất món khác mà không hiểu vì sao. Có 4 món rồi mà số đếm trên cùng vẫn là "0/9".

### 4.3 Hộp "Kỷ vật" có nhân vật xoay (`KeepsakeCabinetDialog`)

- **Khi nào hiện / đóng:** KHÔNG mở được trong chuyến. Chỉ mở từ nút "Kỷ vật" ở màn chuẩn bị (`prep/PrepScreen.tsx:657`). Đóng bằng Esc hoặc "Đóng". Ghi ở đây vì dùng chung nội dung với 4.1.
- **Chữ thật:** Tiêu đề "Kỷ vật"; "Đóng"; dưới nhân vật: "Kỷ vật cùng bạn trên những chặng đường."; [ẩn] "Xem trước nhân vật xoay"; phần còn lại như 4.1 và 4.2.
- **Dữ liệu hiện ra:** Nhân vật 3D của người chơi, tự xoay, mặc đúng ngoại hình và các món đang đeo; danh sách như 4.1.
- **Việc người chơi làm được:** Như 4.1; đeo hay tháo thấy ngay trên nhân vật.
- **Trạng thái:** Như 4.1: (1) trống; (2) có vài món; (3) đủ; (4) thêm khu mini game. Đi một mình, đi nhóm, độ khó: không khác.
- **Ưu tiên:** Nhân vật đang đeo gì, rồi tới món còn thiếu.
- **Ràng buộc cho người thiết kế:** Khung rộng nhất 980px, cột nhân vật 260px đứng yên khi cuộn. Trên điện thoại hai cột xếp thành một.
- **Chỗ dở hiện nay:** Bản có nhân vật (đẹp hơn) lại không có trong chuyến đi, nơi người chơi vừa nhận kỷ vật.

#### Bảng 4.A Mười ba kỷ vật

| Tên | Đeo ở | Cách có | Chữ khi đã có | Hình đang vẽ |
|---|---|---|---|---|
| Sticker Km 0 | Xe | việc Thư gửi lên cao nguyên | Nhớ chuyến mang túi thư của anh Tuấn lên Quản Bạ. | cột cây số đỏ trắng |
| Sticker Cột cờ | Xe | việc Lá cờ trên đỉnh | Nhớ tấm ảnh dang tay dưới Cột cờ, chú Páo dán lên tường. | tấm đỏ, cột cờ vàng |
| Móc khoá quả còn | Balo | việc Núi đôi cho bà | Nhớ tấm ảnh Núi đôi chụp giúp bà Mai gửi cháu. | quả còn hồng có tua |
| Vòng tay chỉ màu | Cổ tay | việc Cuốn vở cho lớp học | Chiếc vòng các em tết, cảm ơn chuyến sách vở lên Lũng Cú. | ba vòng chỉ hồng, vàng, xanh |
| Khăn thổ cẩm | Cổ | việc Sợi lanh dệt dở | Chiếc khăn từ chuyến mang sợi lanh chị Mỷ se tới Đồng Văn. | khăn tím nhạt hoa văn vàng |
| Nón lá | Đầu | việc Người trong tấm ảnh cũ | Chiếc nón cô giáo gửi khi nhận lại tấm ảnh hồi bảy tuổi. | nón lá |
| Hoa cài mũ | Đầu | việc Hạt giống tam giác mạch (mùa hoa) | Bông hoa từ chuyến giao hạt giống bà Dính gửi tới Du Già. | bông hoa 5 cánh vàng |
| Khung ảnh hoàng hôn | Khung ảnh | việc Hoàng hôn Mã Pí Lèng | Khung màu hoàng hôn cô Lan làm riêng để cảm ơn tấm ảnh ở đèo. | khung cam nhạt |
| Khung ảnh cũ | Khung ảnh | việc Người trong tấm ảnh cũ | Nhớ hành trình tìm người trong tấm ảnh bác Quân giữ hai mươi năm. | khung vàng cũ |
| Khăn thổ cẩm chàm | Cổ | trò dệt thổ cẩm ở Cổng trời Quản Bạ, đúng cả 3 trên 3 | Phần thưởng từ trò dệt thổ cẩm ở Quản Bạ. | khăn chàm hoa văn xanh trắng |
| Quả còn Du Già | Balo | trò ném còn ở Du Già, chỉ mùa hoa đào, trúng 3 trên 3 | Phần thưởng từ trò ném còn mùa hoa đào ở Du Già. | quả còn nâu đỏ có tua |
| Khèn nhỏ | Balo | trò thổi khèn ở Phố cổ Đồng Văn và một số homestay, đúng từ 19 trên 24 nhịp | Phần thưởng từ trò thổi khèn trên cao nguyên đá. | cây khèn |
| Chuông dê | Balo | trò lùa dê khi gặp đàn dê qua đường, lùa được từ 7 trên 8 con | Quà của người chăn dê bạn đã giúp dọc đường. | chiếc chuông đồng |

---

## 5. Bản đồ

### 5.1 Bản đồ lớn (`BigMap`)

- **Khi nào hiện / đóng:** Mở bằng N, nút 🗺️ (mặc định chưa ghim), hoặc dòng "Bản đồ" trong menu. Đóng bằng N, Esc, "✕". Bấm ra ngoài không đóng. Bấm vào bản đồ nhỏ KHÔNG mở bản đồ lớn.
- **Chữ thật:** "🗺️ Bản đồ"; "✕" ([ẩn] "Đóng"); [ẩn] "Phóng to", "Thu nhỏ"; "★ Nơi làm nhiệm vụ"; "! Có người nhờ việc"; nút "★ {tên việc}"; "Bạn cùng nhóm"; "Vị trí của bạn"; nút "● {tên bạn} · {km} km"; "Chưa có bạn cùng nhóm"; "Đang tải bản đồ…"; "Không tải được bản đồ"; "© OpenStreetMap contributors" (bắt buộc phải có).
- **Dữ liệu hiện ra:** Vị trí mình và bạn, cập nhật 5 lần mỗi giây; đường đi; chấm địa điểm; dấu nhiệm vụ. Cột phải: 0 đến 3 nút nhiệm vụ, 0 đến 9 bạn. Ví dụ thật: "★ Thư gửi lên cao nguyên", "● Minh · 0.0 km". Số km của bạn là vị trí trên ĐOẠN đường bạn đang đi, KHÔNG phải tổng quãng đường và không phải khoảng cách tới mình.
- **Việc người chơi làm được:** Kéo, phóng to, thu nhỏ (chuột, nút + −, hoặc phím mũi tên và + − khi bản đồ đang được chọn). Bấm tên việc → bay tới nơi làm việc. Bấm tên bạn → bay tới bạn. Không có nút "về vị trí tôi", không đặt được điểm đến, bấm vào chấm không ra tên. Xem bản đồ không tốn gì, nhưng xe dừng và tự lái tắt.
- **Trạng thái:** (1) đang tải; (2) sẵn sàng; (3) lỗi, hoặc quá 20 giây: "Không tải được bản đồ", không có nút thử lại, phải đóng rồi mở lại; (4) có việc: nút nhiệm vụ, mờ khi chưa tải xong (nút tên bạn thì không mờ, nhưng bấm lúc đó chưa có tác dụng); (5) đi một mình: "Chưa có bạn cùng nhóm"; (6) đi nhóm: danh sách bạn, lúc mở bản đồ tự thu phóng để thấy hết mọi người; (7) hai người một xe: người ngồi sau không có dòng và không có chấm riêng. Độ khó: không khác.
- **Ưu tiên:** Thấy đầu tiên: mình đang ở đâu và nơi cần tới. Thứ hai: bạn trong nhóm. Chú giải có thể thu gọn.
- **Ràng buộc cho người thiết kế:** Khung 84% bề ngang × 84% bề cao, cột phải 190px; điện thoại phủ kín màn, cột phải xuống dưới và cao tối đa 150px. Tên bạn dài nhất 16 ký tự, nhãn trên bản đồ bị cắt ở 145px. Tên việc dài nhất 23 ký tự. Bản đồ nền là OpenFreeMap kiểu "Liberty": có màu và nhãn địa danh RIÊNG, vẽ bởi dịch vụ ngoài, đổi màu được đến đâu thì chưa rõ (`hud/map-shared.ts:33`). Không có ảnh chụp nào cho thấy bản đồ nền thật (ảnh chụp đang có dùng nền trơn khi thử nghiệm). Khi mở: mình ở giữa, mức phóng 13; bay tới đâu thì mức 14. Game dừng.
- **Chỗ dở hiện nay:** Các chấm địa điểm do game vẽ không có tên và không có chú giải màu. Chấm của mình trên bản đồ màu `#b6533e` còn trong chú giải màu `#d9855b`. Không có mũi tên chỉ hướng đang đi. Hai nơi có thật trong game là Cột cờ Lũng Cú và Du Già không có chấm điểm dừng.

### 5.2 Dấu nhiệm vụ trên bản đồ (`quest-map-marks.ts`)

- **Khi nào hiện / đóng:** Có trên cả hai bản đồ, từ lúc bản đồ tải xong. Tự đổi khi nhận, xong hay bỏ việc. Không hiện ở màn chuẩn bị.
- **Chữ thật:** Ký hiệu "★" (nơi làm bước hiện tại) và "!" (có người nhờ việc). Tên việc có đặt làm chú thích nhưng KHÔNG BAO GIỜ hiện, vì dấu không nhận chuột.
- **Dữ liệu hiện ra:** Tối đa 3 dấu ★ (mỗi việc một nơi, trùng nơi thì gộp); số dấu "!" là số nơi còn người nhờ việc mà mình chưa nhận: đầu chuyến là 8 nơi (thêm Mèo Vạc vào mùa hoa tam giác mạch).
- **Việc người chơi làm được:** Không bấm được vào dấu. Chỉ bấm được nút "★ {tên việc}" ở cột phải của bản đồ lớn.
- **Trạng thái:** (1) chỉ có "!"; (2) có "★"; (3) một nơi vừa có việc phải làm vừa có người nhờ: chỉ hiện "★"; (4) hết việc: không còn dấu nào. Đi nhóm: chỉ thấy dấu của sổ mình. Hai người một xe, độ khó: không khác.
- **Ưu tiên:** "★" phải nổi hơn "!", và cả hai nổi hơn chấm địa điểm.
- **Ràng buộc cho người thiết kế:** Ký hiệu cỡ chữ 20px trong ô kem bo góc, nằm phía trên chấm địa điểm 10px. Trên bản đồ nhỏ, dấu có thể đè lên chấm của mình khi mình đang ở đúng nơi đó.
- **Chỗ dở hiện nay:** "!" và "★" cùng màu nâu trên nền kem nên khó phân biệt từ xa. Không biết dấu đó là việc nào nếu không mở bản đồ lớn.

### 5.3 Bản đồ nhỏ (`MiniMap`)

- **Khi nào hiện / đóng:** Luôn hiện ở góc trên trái khi lái. Ẩn khi chụp ảnh, cảnh ngắn và khi chuyến kết thúc. Người chơi không tắt được.
- **Chữ thật:** Lúc chờ: "⌁", "Bản đồ nhỏ", "Chờ mở bản đồ"; khi lỗi: "Bản đồ nhỏ", "Không tải được bản đồ". Nút ⓘ mở ra dòng ghi nguồn "© OpenStreetMap contributors" cùng nguồn của bản đồ nền ([ẩn] tên nút: "Nguồn dữ liệu").
- **Dữ liệu hiện ra:** Mình luôn ở giữa, hướng bắc ở trên, cập nhật 5 lần mỗi giây; đường, chấm địa điểm, dấu nhiệm vụ như bản đồ lớn; chấm bạn 9px màu áo của bạn, không có tên.
- **Việc người chơi làm được:** Chỉ bấm được nút ⓘ. Không kéo, không phóng, không mở bản đồ lớn.
- **Trạng thái:** (1) đang chờ; (2) sẵn sàng; (3) lỗi, không có nút thử lại; (4) có bạn; (5) có dấu nhiệm vụ. Hai người một xe, độ khó: không khác.
- **Ưu tiên:** Phụ. Thấy nhanh: đường phía trước cong về đâu, dấu ★ ở hướng nào.
- **Ràng buộc cho người thiết kế:** Ô 180×180px (điện thoại 124×124px), mức phóng 11 nên thấy cả một vùng rộng, không thấy khúc cua gần. Phần ghi nguồn là bắt buộc.
- **Chỗ dở hiện nay:** Mức phóng quá xa để giúp việc lái. Chấm của mình không chỉ hướng xe. Trông như bấm được nhưng bấm không có gì.

#### Bảng 5.A Các lớp trên bản đồ (cả hai bản đồ)

| Lớp | Hình | Màu | Có chú giải? |
|---|---|---|---|
| Đường chính Hà Giang → Mèo Vạc | nét 4px, viền trắng 7px | `#d9855b` | không |
| 4 đoạn đường nhánh | nét 2px, viền trắng 7px | `#829581` | không |
| Cây xăng (24) | chấm bán kính 3px | `#dda078` | không |
| Quán ăn (109) | chấm 3px | `#d6b861` | không |
| Homestay (90) | chấm 3px | `#b8a2ce` | không |
| Tiệm sửa xe (44) | chấm 3px | `#80b5cf` | không |
| 9 điểm dừng trên đường chính | chấm 5px | `#829581` | không |
| Mình | chấm tròn | `#b6533e` | có, nhưng khác màu |
| Bạn | chấm 14px + tên (bản đồ nhỏ: 9px, không tên) | màu áo, một trong 8: Hồng, Đào, Vàng chanh, Xanh bạc hà, Xanh ngọc, Xanh da trời, Tím oải hương, Cam san hô | có danh sách |
| Nơi làm việc | "★" | chữ `#704413` nền `#fff7dc` | có |
| Người nhờ việc | "!" | như trên | có |

#### Bảng 5.B Tên nơi chốn thật

| Nơi | Km trên đường chính |
|---|---|
| TP Hà Giang | 0 |
| Dốc Bắc Sum | 28,5 |
| Cổng trời Quản Bạ | 44,5 |
| Yên Minh | 97,2 |
| Dốc Thẩm Mã | 108,6 |
| Dinh thự họ Vương | 128,9 |
| Phố cổ Đồng Văn | 143,1 |
| Đèo Mã Pí Lèng | 154,2 |
| Mèo Vạc | 165,6 |
| Cột cờ Lũng Cú | nhánh riêng, km 16,3 của đoạn từ Ngã ba Lũng Cú |
| Du Già | nhánh riêng, km 69,8 của đoạn Mèo Vạc → Du Già → TP Hà Giang (dài 137,2 km) |

- Tên điểm dừng dài nhất 17 ký tự ("Cổng trời Quản Bạ", "Dinh thự họ Vương").
- 267 địa điểm (quán, homestay, tiệm, cây xăng), 98 nơi không có tên và được gọi theo loại và số km, ví dụ "Quán ăn · km 79.4".
- Tên địa điểm dài nhất 50 ký tự: "Cong Ty Co Phan Thao Duoc Cao Nguyen - Kapl herbes". Tên tiếng Việt có dấu dài nhất 32 ký tự: "Điểm tiếp xăng bổ sung Bạch Đích". Nhiều tên lấy từ dữ liệu mở nên không có dấu.

---

## 6. Nhạc

### 6.1 Bảng nhạc, phần khung (`MusicPanel`, `Library`)

- **Khi nào hiện / đóng:** Mở và đóng bằng M; mở bằng nút 🎵 hoặc dòng "Nhạc" trong menu; đóng thêm bằng Esc, "✕". Không mở được trong các lúc ở mục 0.2. Tự ẩn (không mất nhạc) khi chụp ảnh, xem cảnh ngắn, chơi mini game, chuyến kết thúc; xong thì hiện lại nếu trước đó đang mở.
- **Chữ thật:** "🎵 Nhạc đường xa"; nút đóng là hình ✕ ([ẩn] "Đóng"); hai tab "Radio Việt Nam", "YouTube".
- **Dữ liệu hiện ra:** Hai tab, nội dung tab (6.2 đến 6.5), và phần "Đang phát" ở cuối bảng khi có bài (6.6).
- **Việc người chơi làm được:** Đổi tab (bấm, hoặc phím mũi tên trái phải khi tab đang được chọn). **Game KHÔNG dừng, nhưng người chơi KHÔNG lái được** khi con trỏ bàn phím còn ở trong bảng: xe trôi chậm dần, hoặc chạy tiếp nếu đang tự lái. Các phím N, J, B, Enter, H, V lúc này cũng không có tác dụng.
- **Trạng thái:** (1) tab Radio; (2) tab YouTube; (3) chưa có bài nào: không có phần "Đang phát"; (4) có bài. Mỗi lần mở lại đều về tab Radio, kể cả khi đang phát YouTube. Đi một mình, đi nhóm, hai người một xe, độ khó: không khác. Nhạc chỉ mình nghe, bạn không nghe thấy.
- **Ưu tiên:** Thấy đầu tiên: bài đang phát và nút dừng. Rồi tới tìm bài. Vì game vẫn chạy nên bảng cần dùng nhanh rồi đóng. Có thể ẩn: ô tìm và danh sách, khi người chơi chỉ muốn dừng hay đổi bài.
- **Ràng buộc cho người thiết kế:** Rộng nhất 520px, cao tối đa bằng màn trừ 190px rồi cuộn. Khi khung YouTube đang hiện mà màn hẹp hơn 1000px, bảng bị đẩy xuống dưới khung (chừa 430px phía trên). Lớp phủ tối vẫn che đường đi dù xe còn chạy.
- **Chỗ dở hiện nay:** Người chơi dễ tưởng game đã dừng vì nhìn giống hệt các hộp thoại khác. Mở đè lên Sổ nhiệm vụ thì Esc và J đóng cái sổ ở dưới trước. Trên màn thấp, phần "Đang phát" nằm cuối nên phải cuộn mới thấy.

### 6.2 Tab "Radio Việt Nam" (`Library`, `music-page-radio`)

- **Khi nào hiện / đóng:** Tab mặc định. Tự tìm ngay khi mở bảng.
- **Chữ thật:** Ô nhập "Tìm tên đài"; nút "Tìm"; "Đang tìm nhạc…"; "Chưa tìm thấy nhạc. Thử tên khác nhé!"; lỗi "Không kết nối được dịch vụ nhạc.", "Tìm nhạc quá lâu. Thử lại nhé!", "Dịch vụ trả về dữ liệu không hợp lệ."; nút "Thử lại".
- **Dữ liệu hiện ra:** Danh sách đài lấy trực tiếp từ dịch vụ ngoài (Radio Browser): khi ô trống là tối đa 20 đài Việt Nam được bình chọn nhiều nhất. Mỗi dòng là "{tên đài}" hoặc "{tên đài} — {nghệ sĩ}". Ví dụ: "VOV Việt Nam". Tên đài do người ngoài đặt, có thể có chữ hoa, ký hiệu lạ.
- **Việc người chơi làm được:** Gõ tên rồi "Tìm" hoặc Enter; bấm một đài → phát ngay. Miễn phí.
- **Trạng thái:** (1) đang tìm; (2) có danh sách; (3) không thấy đài nào; (4) lỗi mạng, có "Thử lại"; (5) quá 8 giây, có "Thử lại"; (6) dữ liệu hỏng, có "Thử lại". Đi một mình, đi nhóm, độ khó: không khác.
- **Ưu tiên:** Danh sách đài. Ô tìm là phụ vì danh sách đã có sẵn.
- **Ràng buộc cho người thiết kế:** Tối đa 20 dòng. Code không đặt giới hạn độ dài tên đài (`packages/shared/src/music/schema.ts:70`): phải chịu được tên dài và xuống dòng. Không có biểu tượng đài.
- **Chỗ dở hiện nay:** Đài đang phát không được đánh dấu trong danh sách. Mỗi đài là một nút to giống hệt nhau nên khó lướt.

### 6.3 Tab "YouTube", ô tìm và dán link (`MusicYouTube`)

- **Khi nào hiện / đóng:** Bấm tab "YouTube".
- **Chữ thật:** Ô nhập "Tìm bài hoặc dán link YouTube" ([ẩn] "Dán link video hoặc playlist YouTube"); nút hình kính lúp ([ẩn] "Tìm"); "Còn {n}/10 lượt tìm hôm nay"; lỗi "Link YouTube không hợp lệ. Thử lại nhé!", "Danh sách đã đầy (200 bài)."
- **Dữ liệu hiện ra:** Số lượt tìm còn lại, 0 đến 10 mỗi ngày; chỉ hiện sau lần tìm đầu tiên có trả lời.
- **Việc người chơi làm được:** Gõ tên → tìm (tốn 1 trong 10 lượt mỗi ngày). Dán link → thêm vào CUỐI danh sách phát, không tốn lượt, nhưng KHÔNG tự phát và chữ vẫn nằm trong ô.
- **Trạng thái:** (1) trống; (2) đang gõ; (3) link hỏng; (4) danh sách đầy; (5) có số lượt còn lại. Bản game không bật tìm kiếm: xem câu "Chưa bật tìm kiếm" ở 6.4. Đi một mình, đi nhóm, độ khó: không khác.
- **Ưu tiên:** Ô nhập là chính. Số lượt còn lại là phụ, nhưng cần thấy khi sắp hết.
- **Ràng buộc cho người thiết kế:** Tìm tối đa 100 ký tự. Một ô làm hai việc (tìm và dán link).
- **Chỗ dở hiện nay:** Dán link xong không có dấu hiệu gì là đã thêm, vì danh sách nằm dưới và không tự phát.

### 6.4 Kết quả tìm YouTube (`MusicYouTube`, `music-search-list`)

- **Khi nào hiện / đóng:** Sau khi tìm. Đóng bằng nút ✕ ([ẩn] "Xoá kết quả tìm").
- **Chữ thật:** "Đang tìm nhạc…"; "Kết quả tìm"; "Chưa tìm thấy nhạc. Thử tên khác nhé!"; lỗi "Bạn đã dùng hết 10 lượt tìm hôm nay", "Hết hạn mức tìm kiếm chung hôm nay", "Nhập tên bài để tìm.", "Không kết nối được dịch vụ tìm kiếm.", "Chưa bật tìm kiếm"; dưới mọi câu lỗi có "Bạn vẫn có thể dán link YouTube."; [ẩn] "Thử lại", "Phát", "Phát tiếp theo", "Thêm vào cuối"; trong dòng: "· Đã thêm".
- **Dữ liệu hiện ra:** Tối đa 10 bài: ảnh nhỏ, tên bài, tên kênh.
- **Việc người chơi làm được:** Mỗi bài 3 nút hình: phát ngay, phát tiếp theo, thêm vào cuối. Mờ khi danh sách đã đủ 200 bài; "Thêm vào cuối" còn mờ khi bài đã có trong danh sách. "Thử lại" chỉ có khi lỗi kết nối.
- **Trạng thái:** (1) đang tìm; (2) có kết quả; (3) không có kết quả; (4) hết 10 lượt của mình; (5) hết hạn mức chung của cả game; (6) chưa gõ gì; (7) lỗi kết nối, có "Thử lại"; (8) chưa bật tìm kiếm; (9) bài đã có trong danh sách. Đi một mình, đi nhóm, độ khó: không khác.
- **Ưu tiên:** Tên bài và nút phát. Kênh là phụ.
- **Ràng buộc cho người thiết kế:** Tên bài và tên kênh do YouTube cung cấp, code không đặt giới hạn độ dài (`packages/shared/src/music/youtube-search.ts:94`). Mỗi dòng có 1 ảnh + 2 dòng chữ (cắt bằng "…") + 3 nút hình 36×36px. Danh sách kết quả cao tối đa 160px rồi cuộn riêng.
- **Chỗ dở hiện nay:** Ba nút hình cạnh nhau (▶, ▶|, +) khó phân biệt nếu không rê chuột. Trên điện thoại không có rê chuột.

### 6.5 Danh sách phát YouTube (`MusicYouTube`, `music-queue`)

- **Khi nào hiện / đóng:** Luôn có ở cuối tab YouTube.
- **Chữ thật:** "Danh sách phát"; "{số}/200"; "Tìm bài hoặc dán link để thêm nhạc."; [ẩn] "Lặp lại danh sách", "Trộn danh sách", "Đưa lên", "Đưa xuống", "Xoá khỏi danh sách". Bài dán link mà chưa biết tên thì hiện "YouTube".
- **Dữ liệu hiện ra:** Số thứ tự, tên bài, 0 đến 200 bài.
- **Việc người chơi làm được:** Bấm tên → phát; kéo thả hoặc nút lên/xuống để đổi chỗ; xoá (không hỏi lại); bật tắt lặp lại; trộn (mờ khi dưới 2 bài). Lưu trên máy này.
- **Trạng thái:** (1) trống; (2) có bài; (3) bài đang phát được đánh dấu; (4) lặp lại đang bật; (5) đang kéo, có vạch chỉ chỗ thả; (6) đầy 200. Đi một mình, đi nhóm, độ khó: không khác.
- **Ưu tiên:** Bài đang phát, rồi bài kế tiếp.
- **Ràng buộc cho người thiết kế:** Phải chịu được 200 dòng: cao tối đa 220px rồi cuộn riêng. Mỗi dòng có số thứ tự, tên bài (cắt bằng "…") và 3 nút hình 36×36px. Chú thích của nút chỉ hiện khi rê chuột hoặc chọn bằng bàn phím.
- **Chỗ dở hiện nay:** Trên điện thoại, bốn thứ trong một dòng làm tên bài chỉ còn vài chữ.

### 6.6 "Đang phát" đầy đủ, trong bảng nhạc (`NowPlaying`)

- **Khi nào hiện / đóng:** Cuối bảng nhạc, ở cả hai tab, khi đã chọn một bài hay một đài. Không đóng riêng được.
- **Chữ thật:** "Đang phát"; "{tên bài} — {nghệ sĩ}"; [ẩn] "Phát", "Tạm dừng", "Bài sau", "Âm lượng"; lỗi: xem bảng 6.A.
- **Dữ liệu hiện ra:** Tên đài hoặc bài; thanh âm lượng nhạc 0 đến 100%, mặc định 60%, không hiện con số.
- **Việc người chơi làm được:** Phát, tạm dừng, chỉnh âm lượng nhạc. "Bài sau" chỉ có với YouTube khi có từ 2 bài hoặc là playlist. Radio không có nút dừng hẳn, chỉ tạm dừng.
- **Trạng thái:** (1) đang phát; (2) tạm dừng; (3) đang tải, KHÔNG có dấu hiệu riêng; (4) lỗi; (5) đài của lần chơi trước được nhớ lại, chưa phát. Đi một mình, đi nhóm, độ khó: không khác.
- **Ưu tiên:** Tên bài và nút phát/dừng.
- **Ràng buộc cho người thiết kế:** Tên cắt bằng dấu "…" trên một dòng. Nút 44px.
- **Chỗ dở hiện nay:** Chữ "Đang phát" vẫn hiện cả khi đang dừng, đang tải hoặc đang lỗi.

### 6.7 Viên "đang phát" thu gọn dưới hàng nút (`NowPlaying`, `compact`)

- **Khi nào hiện / đóng:** Ngay dưới hàng nút ghim, khi đã có bài và bảng nhạc đang đóng. Không có cách tắt: đài radio cuối cùng được nhớ lại mỗi lần vào game, nên người từng nghe radio sẽ luôn thấy viên này.
- **Chữ thật:** Tên bài hoặc đài; câu lỗi nếu có; [ẩn] "Phát", "Tạm dừng", "Bài sau".
- **Dữ liệu hiện ra:** Như 6.6, không có thanh âm lượng, không có chữ "Đang phát".
- **Việc người chơi làm được:** Phát, tạm dừng, bài sau. Bấm vào tên KHÔNG mở bảng nhạc.
- **Trạng thái:** (1) đang phát; (2) tạm dừng; (3) lỗi, chữ nhỏ 10px cắt bằng "…"; (4) có khung YouTube: bị đẩy sang trái cùng hàng nút. Đi một mình, đi nhóm, độ khó: không khác.
- **Ưu tiên:** Phụ khi đang chạy. Nên nhỏ, không che đường.
- **Ràng buộc cho người thiết kế:** 260 × 58px trên máy tính, rộng 112px trên điện thoại. Khi khung YouTube đang hiện: rộng 180px trên máy tính, 134px trên điện thoại. Nút 44px.
- **Chỗ dở hiện nay:** Khi có khung YouTube, viên trôi vào giữa màn, đè lên đường và xe. Trên điện thoại nó đè lên vòng chỉ số và thẻ báo điểm sắp tới, tên bài chỉ còn vài chữ.

### 6.8 Khung YouTube (`YouTubeFrame`)

- **Khi nào hiện / đóng:** Hiện khi bài đang chọn là từ YouTube, kể cả khi bảng nhạc đóng và cả trong mini game. Ẩn khi chụp ảnh, cảnh ngắn, chuyến kết thúc (nhạc có dừng lúc ẩn hay không: chưa rõ, `hud/Hud.tsx:805`). Đóng bằng ✕.
- **Chữ thật:** "YouTube"; "✕" ([ẩn] "Dừng YouTube"); câu lỗi như bảng 6.A.
- **Dữ liệu hiện ra:** Video của YouTube, đúng 200×200px.
- **Việc người chơi làm được:** Dùng các nút có sẵn trong video; ✕ dừng hẳn và cất khung.
- **Trạng thái:** (1) đang phát; (2) cần bấm ▶ trong khung; (3) lỗi, có câu dưới khung; (4) ẩn. Đi một mình, đi nhóm, độ khó: không khác.
- **Ưu tiên:** Phụ, nhưng không được che hay thu nhỏ: quy định của YouTube.
- **Ràng buộc cho người thiết kế:** PHẢI thấy trọn, tối thiểu 200×200px, không phủ gì lên. Hiện đặt cách đỉnh 140px, mép phải 24px (điện thoại 130px và 12px), nằm trên cả bảng nhạc.
- **Chỗ dở hiện nay:** Chiếm góc trên phải và đẩy lệch cả hàng nút lẫn viên đang phát. Trên điện thoại chiếm hơn nửa bề ngang.

#### Bảng 6.A Nguồn nhạc và các câu lỗi

| | Radio Việt Nam | YouTube |
|---|---|---|
| Lấy từ | dịch vụ Radio Browser | tìm qua máy chủ game (10 lượt mỗi ngày), hoặc dán link |
| Cần mạng | có | có |
| Hình | không | video 200×200px, bắt buộc hiện |
| Danh sách | tối đa 20 đài, không lưu | tối đa 200 bài, lưu trên máy |
| Bài sau | không | có |
| Nhớ lần sau | đài cuối cùng | danh sách và chế độ lặp lại |

| Câu lỗi (chữ thật) | Khi nào |
|---|---|
| "Bấm ▶ để phát" | trình duyệt chặn tự phát, radio |
| "Bấm ▶ ngay trong khung YouTube để phát" | trình duyệt chặn tự phát, YouTube |
| "Không phát được bài này" | đài không trả lời sau 15 giây, hoặc đứng quá 20 giây, hoặc lỗi khác |
| "Thiết bị không hỗ trợ phát bài này" | máy không đọc được |
| "Video này không cho phát trong game" | chủ video chặn |
| "Không tìm thấy video này" | video đã xoá hoặc riêng tư |

| Trạng thái nhạc | Phần "Đang phát" trong bảng | Viên thu gọn dưới hàng nút | Khung YouTube |
|---|---|---|---|
| Chưa có bài | không hiện | không hiện | ẩn |
| Đài nhớ từ lần trước, chưa bấm phát | tên đài, nút ▶ | hiện ngay khi vào game: tên đài, nút ▶ | ẩn |
| Đang tải | tên bài, nút ▶, KHÔNG có dấu hiệu đang tải | như vậy | hiện nếu là bài YouTube |
| Đang phát | tên bài, nút tạm dừng | tên bài, nút tạm dừng | video chạy |
| Tạm dừng | tên bài, nút ▶ | tên bài, nút ▶ | video đứng |
| Lỗi hoặc bị chặn tự phát | tên bài, nút ▶, câu lỗi | tên bài, nút ▶, câu lỗi cắt bằng "…" | câu lỗi dưới video |

---

## 7. Chat nhóm

### 7.1 Cửa sổ chat khi đang đi (`ChatPanel`, `hud`)

- **Khi nào hiện / đóng:** Chỉ có khi đi nhóm và nhóm đã xuất phát. Mở bằng Enter, nút 💬, hoặc dòng "Chat nhóm" trong menu. Đóng bằng Esc hoặc "Đóng chat". Gửi xong vẫn mở. Các lúc không mở được: xem 0.2.
- **Chữ thật:** "Chat nhóm"; "Đóng chat"; khi trống "Gửi lời chào tới cả đoàn nhé!"; ô nhập "Nhắn cho cả đoàn…"; "Gửi"; dưới tin hỏng "⚠ chưa gửi được"; câu báo 4 giây "Chậm lại chút nhé…" hoặc "⚠ chưa gửi được"; [ẩn] "Tin nhắn nhóm", "Emoji nhanh", "Gửi {emoji}", "Tin nhắn".
- **Dữ liệu hiện ra:** Tối đa 50 tin gần nhất: tên người gửi, nội dung. Tin của mình bên phải nền xanh nhạt, của bạn bên trái nền kem. Không có giờ gửi, không có màu riêng từng người. Năm nút gửi nhanh: 👍 ⛽ 📸 🛑 😴.
- **Việc người chơi làm được:** Gõ và gửi (Enter hoặc "Gửi"); bấm một emoji là GỬI NGAY, không vào ô nhập. Tối đa 5 tin trong 10 giây, quá thì "Chậm lại chút nhé…". Miễn phí. Khi con trỏ ở ô nhập, phím không điều khiển xe: xe trôi chậm dần, hoặc chạy tiếp nếu đang tự lái. Tin hỏng không có nút gửi lại.
- **Trạng thái:** (1) chưa có tin; (2) có tin; (3) tin gửi hỏng; (4) gửi quá nhanh; (5) đang gõ: phím không lái được xe; (6) cửa sổ mở nhưng con trỏ không ở ô nhập (người chơi bấm ra đường): lái bình thường, Enter đưa con trỏ về ô nhập. Đi một mình: không có chat. Hai người một xe: cùng một cửa sổ chung cả nhóm, không có kênh riêng cho hai người. Độ khó: không khác.
- **Ưu tiên:** Tin mới nhất và ô nhập. Emoji nhanh rất đáng dùng khi đang lái, vì chỉ cần một lần bấm. Có thể ẩn: tiêu đề và tin cũ.
- **Ràng buộc cho người thiết kế:** Tin bị CẮT IM LẶNG còn 120 ký tự, dù ô nhập cho gõ tới 200. Tên tối đa 16 ký tự, nhóm tối đa 10 người. Rộng nhất 340px. Game KHÔNG dừng, nên cửa sổ không được che đường, đồng hồ tốc độ và các chỉ số.
- **Chỗ dở hiện nay:** Ở 1280×720, cửa sổ che đồng hồ tốc độ, vòng chỉ số và câu "Nhấn E để ghé…". Người nhận không biết 🛑 hay 😴 nghĩa là gì, vì không có chữ đi kèm.

### 7.2 Nút 💬 và số tin chưa đọc (`HudPin`, `chat-toggle`)

- **Khi nào hiện / đóng:** Gần cuối hàng nút ghim (chỉ còn 📜 đứng sau, nếu ghim). Chỉ có khi đi nhóm, còn ghim, và cửa sổ chat đang đóng.
- **Chữ thật:** Hình 💬 và chữ phím "Enter"; [ẩn] "Mở chat nhóm" hoặc "Mở chat nhóm, {số} tin chưa đọc".
- **Dữ liệu hiện ra:** Số tin chưa đọc, từ 1, không trần. Đếm tin của người khác tới lúc cửa sổ đang đóng. Về 0 khi mở cửa sổ.
- **Việc người chơi làm được:** Bấm → mở chat, con trỏ vào ô nhập ngay.
- **Trạng thái:** (1) không có tin mới; (2) có số; (3) đã bỏ ghim: số chuyển sang ☰; (4) đi một mình: không có nút. Hai người một xe, độ khó: không khác.
- **Ưu tiên:** Số chưa đọc cần thấy khi liếc, nhưng nhẹ hơn cảnh báo về xe.
- **Ràng buộc cho người thiết kế:** Nút 48×48px, chữ "Enter" phải vừa góc nút; số có thể tới 2 đến 3 chữ số.
- **Chỗ dở hiện nay:** Số đếm rất nhỏ và nằm xa chỗ tin nổi hiện ra.

### 7.3 Tin nổi (`ChatPanel`, `chat-toast`)

- **Khi nào hiện / đóng:** Khi có tin mới của người khác mà cửa sổ chat đang đóng. Tự mất sau 4 giây; tin mới thay tin cũ. Mất ngay khi mở chat.
- **Chữ thật:** "{tên bạn}: {nội dung}". Ví dụ trong ảnh chụp: "Minh: Chào cả nhóm".
- **Dữ liệu hiện ra:** Tên tối đa 16 ký tự + nội dung tối đa 120 ký tự. Chỉ tin MỚI NHẤT; nhiều tin tới cùng lúc thì các tin trước không thấy.
- **Việc người chơi làm được:** Không bấm được để trả lời.
- **Trạng thái:** (1) có tin; (2) không có gì. Có cả khi chụp ảnh và chơi mini game. Đi một mình: không có. Hai người một xe, độ khó: không khác.
- **Ưu tiên:** Đủ để đọc trong 4 giây khi đang lái, không che đường.
- **Ràng buộc cho người thiết kế:** Dài nhất khoảng 138 ký tự kể cả tên, tức 3 đến 4 dòng ở bề ngang 340px. Emoji gửi nhanh hiện thành một ký tự.
- **Chỗ dở hiện nay:** Hiện ở góc dưới trái, ngay cạnh hoặc đè lên ô ví tiền.

### 7.4 Chat ở phòng chờ (`ChatPanel`, `lobby`)

- **Khi nào hiện / đóng:** Luôn mở trong phòng chờ nhóm, trước khi xuất phát. Không đóng được. Tin còn giữ nguyên khi vào chuyến đi.
- **Chữ thật:** Như 7.1 nhưng KHÔNG có "Đóng chat".
- **Dữ liệu hiện ra:** Như 7.1.
- **Việc người chơi làm được:** Như 7.1.
- **Trạng thái:** (1) chưa có tin; (2) có tin; (3) tin hỏng; (4) gửi quá nhanh. Mọi tin coi như đã đọc. Đi một mình: không có phòng chờ. Hai người một xe, độ khó: không khác.
- **Ưu tiên:** Phụ so với danh sách thành viên và nút xuất phát.
- **Ràng buộc cho người thiết kế:** Cao cố định 360px, rộng hết cột. Giới hạn chữ như 7.1.
- **Chỗ dở hiện nay:** Chiếm nhiều chỗ dù thường chỉ có vài tin.

#### Bảng 7.A Gửi nhanh và các giới hạn của chat

| Gửi nhanh | Chữ giải thích trong game | Bấm vào thì |
|---|---|---|
| 👍 | không có | gửi ngay cho cả đoàn |
| ⛽ | không có | gửi ngay |
| 📸 | không có | gửi ngay |
| 🛑 | không có | gửi ngay |
| 😴 | không có | gửi ngay |

| Giới hạn | Số thật |
|---|---|
| Độ dài một tin | giữ 120 ký tự; ô nhập cho gõ tới 200, phần dư bị cắt không báo |
| Tốc độ gửi | 5 tin trong 10 giây, tính cả emoji |
| Số tin còn giữ trên màn | 50 tin gần nhất; mất khi rời nhóm |
| Tên người chơi | tối đa 16 ký tự |
| Số người trong nhóm | tối đa 10 |
| Tin nổi | 4 giây, chỉ tin mới nhất |
| Câu báo gửi nhanh quá hoặc gửi hỏng | 4 giây |
| Số tin chưa đọc | không có mức trần |

---

## 8. Điều bất ngờ người thiết kế phải biết

1. **Nhạc và Chat KHÔNG dừng game**, còn Menu, Cài đặt, Bản đồ lớn, Sổ nhiệm vụ và Balo thì có. Hai cái không dừng cần trông khác hẳn, vì đường vẫn đang chạy phía sau.
2. Mở Menu, Bản đồ, Sổ hay Balo làm **xe đứng lại ngay và tắt tự lái mà không báo**. Đóng lại, người chơi phải lên ga và bật lại L.
3. Chat và Nhạc là hai **bảng** duy nhất mở được trong khi tự lái vẫn chạy (còi và vẫy tay cũng dùng được lúc đó). Nhưng khi con trỏ còn ở trong hai bảng này thì người chơi không lái được, dù xe vẫn đang chạy.
4. Cửa sổ chat đang mở thì không tự đóng: nó còn trong chế độ chụp ảnh và mini game, nằm dưới lớp phủ của balo và menu điểm dừng. Khung YouTube cũng còn trong mini game.
5. Balo không bỏ đồ ra được, chỉ có thể dùng bớt, nhưng menu điểm dừng lại nói "Bạn hãy bớt đồ trong balo." Con số ở balo cũng không tính hàng nhiệm vụ đang chiếm chỗ.
6. Áo ấm, Sạc dự phòng và Máy ảnh chỉ mở thêm lựa chọn ở vài thẻ sự kiện, dù chữ ghi "Tự động có tác dụng khi mang theo". Chế độ chụp ảnh (P) không cần Máy ảnh.
7. Trong chuyến không mua thêm đồ được. Ở độ khó "Thư giãn", bộ vá săm, bộ dụng cụ và can xăng gần như không có lúc dùng.
8. "Đã giữ {số}/9 kỷ vật" không đếm 4 món mini game, và món mini game chưa có thì không được nhắc tới. Bốn món tranh nhau một chỗ đeo ở Balo.
9. Bản đồ lớn: chấm địa điểm của game không tên, không chú giải; Cột cờ Lũng Cú và Du Già không có chấm; không có "về vị trí tôi", không có thử lại; số km của bạn không phải khoảng cách tới mình. Bản đồ nền có nhãn và màu riêng của dịch vụ ngoài.
10. Khung YouTube phải thấy trọn, tối thiểu 200×200px, không gì được che.
11. Đài radio cuối cùng được nhớ lại mỗi lần vào game, nên viên "đang phát" không bao giờ tắt được. Dán link YouTube chỉ thêm vào danh sách, không phát.
12. Tin chat bị cắt im lặng còn 120 ký tự dù ô nhập nhận tới 200.
13. Cài đặt không có nút lùi về menu; nút ☰ không có phím; âm lượng nhạc không nằm trong Cài đặt.

## 9. Chưa rõ

- Chế độ chụp ảnh và cảnh ngắn ẩn khung YouTube (`hud/Hud.tsx:805`), nhưng nhạc YouTube có tiếp tục kêu lúc đó hay không: chưa rõ, code không có lệnh tạm dừng.
- Phím M ở màn chuẩn bị: điều kiện trong code không chặn (`hud/MusicPanel.tsx:291-311`), nhưng chưa có ảnh chụp nào xác nhận.
- Tên đài radio (`packages/shared/src/music/schema.ts:70`), tên bài và tên kênh YouTube (`packages/shared/src/music/youtube-search.ts:94`) không có giới hạn độ dài trong code, nên không biết tên dài nhất thật là bao nhiêu.
- Màu của bản đồ nền "Liberty" đổi được tới đâu (`hud/map-shared.ts:33`); chưa có ảnh chụp bản đồ nền thật.
