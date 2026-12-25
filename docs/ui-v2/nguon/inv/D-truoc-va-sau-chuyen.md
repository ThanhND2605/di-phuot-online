# D. Trước chuyến, sau chuyến và đi cùng nhau

Kiểm kê giao diện ĐANG CÓ của "Phượt Chibi" (bản sao code trong scratchpad). Chỉ mô tả, không đề xuất thiết kế mới.

**Cách đọc**

- Chữ trong "ngoặc kép" là chữ thật, chép nguyên từ file tiếng Việt. `{…}` là chỗ game điền vào, giữ nguyên tên trong code: `{name}` và `{nickname}` = tên người chơi, `{driver}` = tên người lái, `{code}` = mã phòng, `{count}` `{total}` = số đếm, `{km}` = số km, `{fare}` `{price}` `{share}` = số tiền.
- **[ẩn]** = chỉ hiện khi rê chuột hoặc dành cho máy đọc màn hình. Không vẽ thành chữ cố định.
- **[đang hiện]** = số người chơi nhìn thấy trên màn hôm nay. **[chỉ có trong code]** = số có thật, game đang dùng để tính, nhưng màn hôm nay KHÔNG cho thấy.
- **(tính ra)** = tôi cộng nhân từ số trong code, không phải số có sẵn.
- **(suy ra từ code)** = đọc code mà kết luận, chưa có ảnh chụp hay lần chạy thử nào xác nhận.
- `tệp:dòng` chỉ để tra lại. Đường dẫn tính từ `apps/web/src/` nếu không ghi khác.
- Mỗi màn có đủ 8 mục. Trạng thái được đánh số để đếm.
- Game có hai ngôn ngữ (VI, EN). Chỗ nào chữ tiếng Anh dài hơn hẳn thì có ghi "EN {số} ký tự" để chừa chỗ.
- Hai trang chỉ dành cho người làm game, không cần vẽ: thêm `?characters=1` (phòng trưng bày nhân vật) và `?fly=1` (bay xem địa hình) vào địa chỉ.

**Mục lục:** 0 Luật chung · 1 Lúc tải · 2 Khung màn chuẩn bị · 3 Chuyến dở · 4 Bước 1 Độ khó và mùa · 5 Bước 2 Xe · 6 Bước 3 Balo · 7 Bước 4 Ngân sách · 8 Nhân vật · 9 Lập nhóm và phòng chờ · 10 Hộ chiếu và tài khoản · 11 Nhóm trong lúc đi · 12 Hai người một xe · 13 Đi bộ, xe ôm, thuê xe · 14 Kết chuyến · 15 Cái gì hiện cùng lúc · 16 Dữ liệu có mà chưa cho xem · 17 Chưa rõ

---

## 0. Luật chung cần biết trước khi vẽ

#### 0.1 Đường đi qua các màn

- **Đi một mình:** mở trang → tải thế giới 3D → màn chuẩn bị (có chuyến dở thì hiện thẻ chuyến dở trước) → bước 1, 2, 3, 4 → "Lên đường" → đi → tới Mèo Vạc: thẻ chọn về bằng xe khách hay đi tiếp → tổng kết → "Đi chuyến mới" (trang tự tải lại, về màn chuẩn bị).
- **Đi nhóm:** màn chuẩn bị → "👥 Đi nhóm" → tạo phòng hoặc vào phòng bằng mã → phòng chờ (chat, ghép đôi) → chủ phòng bấm "Xuất phát" → MỖI người tự làm lại bước 1 đến 4 (độ khó và mùa đã khoá theo phòng, trên đầu có băng "Phòng {code} · {count} người") → mỗi người tự bấm "Lên đường", không chờ nhau.
- Màn chuẩn bị là một hộp thoại nổi trên thế giới 3D đang chạy thật phía sau, không phải trang riêng.

#### 0.2 Cái gì làm game dừng?

| Lúc này | Xe và chỉ số của mình | Bạn trong nhóm |
|---|---|---|
| Màn chuẩn bị, hộ chiếu, kỷ vật (mở từ màn chuẩn bị) | chưa chạy | vẫn đi bình thường |
| Thẻ "Tới Mèo Vạc rồi!" | dừng, khoá hết phím lái | vẫn đi bình thường |
| Tổng kết | dừng hẳn | vẫn đi bình thường |
| Bản đồ lớn (có danh sách bạn) | dừng | vẫn đi bình thường |
| Chế độ chụp ảnh, chụp chung | dừng | ai vào chụp thì người đó dừng |
| Chat trong lúc đi | KHÔNG dừng | vẫn đi bình thường |
| Bảng hai người một xe, điểm thuê xe, hỏi xuống xe | KHÔNG dừng | vẫn đi bình thường |
| Các dòng báo tụt lại, báo bạn ngã | KHÔNG dừng | vẫn đi bình thường |

Người này mở gì cũng không làm dừng game của người kia, trừ hai trường hợp: (1) hai người trên một xe, người lái dừng thì xe đứng, người ngồi sau đứng theo nhưng đồng hồ và chỉ số của người ngồi sau vẫn chạy (suy ra từ code); (2) chủ phòng mở chụp chung thì các bạn ở gần (trong 60 m, không bận) bị đưa vào chế độ chụp ảnh và xe dừng lại (`net/group-photo.ts:219`).

#### 0.3 Phím

| Màn | Phím |
|---|---|
| Màn chuẩn bị, phòng chờ, nhân vật | chỉ Tab, Enter, Space. Không có phím tắt. Esc không làm gì |
| Hộ chiếu, Kỷ vật | Esc đóng (hộ chiếu: Esc đóng biểu mẫu trước, bấm lần nữa mới đóng cả màn) |
| Chat trong lúc đi | Enter mở, Esc đóng |
| Bản đồ lớn | N mở, N hoặc Esc đóng |
| Thẻ "Tới Mèo Vạc rồi!" | 1, 2, Tab, Enter |
| Hai người một xe | KHÔNG có phím nào. Chỉ bấm chuột hoặc chạm. Esc chỉ để huỷ hộp hỏi xuống xe |
| Điểm thuê xe | KHÔNG có phím nào. Esc chỉ để huỷ hộp hỏi về bằng xe khách |
| Tổng kết | chỉ Tab, Enter |

#### 0.4 Cách viết số

- Tiền: `1.700.000 đ` (chấm ngăn hàng nghìn, cách, chữ đ).
- Km đang viết LỘN XỘN: thẻ chuyến dở, thẻ quay lại đoàn, danh sách bạn trên bản đồ lớn, ảnh dùng dấu chấm (`0.1 km`); tổng kết và báo tụt lại dùng dấu phẩy (`0,1 km`, `3,0 km`). Thẻ quay lại đoàn còn viết "km" ĐỨNG TRƯỚC số.
- Thể tích và cân nặng trên màn cũng dùng dấu chấm (`1.5 L`, `0.5 kg`, `0.0 / 15 kg`), trong khi chính tên món lại viết "Nước 1,5 L". Các bảng trong ghi chú này viết theo lối Việt (dấu phẩy). Người thiết kế nên chốt một kiểu.
- Km trên thẻ chuyến dở, thẻ quay lại đoàn và danh sách bạn là km tính trên ĐOẠN ĐƯỜNG đang đứng, không phải tổng đã đi. Vào vòng Du Già là đếm lại từ 0. Chỉ màn tổng kết mới dùng tổng quãng đường.
- Cung đường (km để vẽ ví dụ): Hà Giang → Mèo Vạc 165,6 km; vòng Mèo Vạc → Du Già → TP Hà Giang 137,2 km; cả vòng khoảng 303,6 km (tính ra: 165,626 + 137,154 + 0,788 km đoạn nối từ ngã ba QL34 về lại km 0).
- Đồng hồ game và quãng đường chạy nhanh gấp 3 lần đời thật.

#### 0.5 Khuôn hộp hiện nay (chỉ để biết, đang được thay)

- Màn chuẩn bị: rộng tối đa 900 px, cao tối đa bằng màn trừ 96 px, đệm trong 22 px. Nền kem #fff9eb, chữ nâu #51443c, thẻ chọn #dceacb viền #7d946b, lỗi #a12d2d, phông Nunito.
- Hộ chiếu rộng tối đa 760 px. Tổng kết rộng tối đa 820 px. Các hộp hỏi nhỏ và thẻ Mèo Vạc rộng tối đa 420 px.
- Mốc màn hẹp: 600 px (mọi lưới thành 1 cột). Mốc màn thấp: 520 px (cả hộp cuộn, hàng nút dính đáy).

#### 0.6 Chỗ tiếng Anh dài hơn hẳn tiếng Việt (chừa chỗ)

| Nằm ở | VI | EN |
|---|---|---|
| Nút mời đi đôi cạnh tên người trong phòng chờ | "Mời đi đôi" (10) | Invite to ride together (23) |
| Nút gọi xe ôm | "Gọi xe ôm" (9) | Call a motorbike taxi (21) |
| Kiểu mũ | "Mũ 3/4" (6) | Three-quarter helmet (20) |
| Tên mùa | "Hoa cải vàng" (12) | Yellow mustard flowers (22) |
| Việc bạn đang làm, trên bảng tên 3D | "Đang chờ xe ôm" (14) | Waiting for a motorbike taxi (28) |
| Người ngồi sau chờ bạn chọn xe | "Chờ {name} chọn xe" (18) | Waiting for {name} to choose a bike (35) |
| Báo chụp chung khi đang bận | "Đoàn đang chụp chung, xong việc rồi chụp sau nhé" (48) | The group is taking a photo. Finish what you’re doing and join next time (72) |
| Hỏi trước khi xuống xe | câu ở mục 12.4 (78) | You will be left here while your companion keeps the bike. You will need to walk or call a motorbike taxi. (106) |
| Khoá thời tiết thật | câu ở mục 7.2 (75) | Real weather is available only for the current season: Open-Meteo forecasts are for today. (90) |

---

## 1. Lúc tải

### 1.1 Thế giới đang tải, và lỗi tải (`App`, `World`, `Hud`)

- **Khi nào hiện / đóng:** hiện ngay khi mở trang, tự mất khi đường và địa hình quanh xe đã có. Hiện LẠI giữa chuyến mỗi khi xe tới vùng chưa tải kịp: xe đứng yên chờ, tốc độ được giữ lại (`world/World.tsx:1187-1191`). Không có phím đóng.
- **Chữ thật:** tên game "Phượt Chibi" kèm ✿ · "Đang tải..." (ba dấu chấm rời) · "Đang tải địa hình…" (dấu ba chấm liền) · lỗi "Không tải được dữ liệu — hãy tải lại trang" · chân trang "© OpenStreetMap contributors" và nút "Nguồn dữ liệu".
- **Dữ liệu hiện ra:** không có phần trăm, không có thanh tiến độ. Chân trang còn hiện FPS (phần này thuộc nhóm bảng điều khiển lúc lái).
- **Người chơi làm được:** không gì cả. Lỗi thì phải tự tải lại trang, không có nút.
- **Trạng thái (4):** (1) tải lần đầu: "Đang tải..." giữa màn, màn chuẩn bị CHƯA hiện vì chưa có dữ liệu chuyến; (2) sẵn sàng: không có chữ; (3) tải thêm giữa đường: HAI dòng "Đang tải..." và "Đang tải địa hình…" cùng hiện gần như chồng lên nhau ở giữa màn; (4) lỗi: dòng lỗi giữa màn. Lúc đang được cứu hộ mà lỗi thì dòng lỗi nằm trên màn cứu hộ.
- **Ưu tiên:** đang tải hay đã lỗi. Phần còn lại là phụ.
- **Ràng buộc khi vẽ:** nền phía sau là màu trời trơn (chưa có cảnh 3D) ở lần tải đầu, nhưng là cảnh 3D đứng hình ở lần tải giữa đường. Câu lỗi dài 42 ký tự. Dòng ghi nguồn bản đồ "© OpenStreetMap contributors" bắt buộc phải luôn nhìn thấy được ở đâu đó. "Lên đường" không chờ địa hình: người chơi bấm xong vẫn có thể thấy trạng thái (3) ngay lập tức.
- **Chỗ dở hiện nay:** không có màn chào, không có hình; hai câu "đang tải" khác kiểu chữ đè nhau; lỗi không có nút "tải lại".

---

## 2. Khung màn chuẩn bị

### 2.1 Khung chung, đầu trang và các nút dưới cùng (`PrepScreen`)

- **Khi nào hiện / đóng:** hiện ngay khi dữ liệu chuyến có, trước mọi chuyến đi. Chỉ đóng khi bấm "Lên đường" hoặc "Tiếp tục chuyến đi" (hoặc quay lại đoàn thành công). Không có nút X, Esc không làm gì.
- **Chữ thật:** hai nút ngôn ngữ "VI" và "EN" ([ẩn] "Ngôn ngữ", "Chọn tiếng Việt", "Chọn tiếng Anh") · hình "🛵 ✿" · tiêu đề "Hẹn nhau trên cung đường" · dòng dưới "Hà Giang → Mèo Vạc → vòng Du Già · Chuẩn bị một chuyến đi thật vui!" · nút "👥 Đi nhóm" · nút "Nhân vật" (khi đang mở phần nhân vật thì đổi thành "Trở lại chuẩn bị") · nút "Hộ chiếu và tài khoản" · nút "Kỷ vật" · hàng nút bước: "Quay lại", "Tiếp theo" + " →", ở bước 4 là "Lên đường" + " →".
- **Dữ liệu hiện ra:** chỉ có chữ. Không hiện tên người chơi, không hiện số dấu hộ chiếu hay số kỷ vật đang có.
- **Người chơi làm được:** đổi ngôn ngữ (áp dụng ngay, nhớ cho lần sau) · mở đi nhóm · mở nhân vật · mở hộ chiếu · mở kỷ vật · tới, lui bước. Mọi thứ miễn phí, chưa trừ tiền cho tới khi bấm "Lên đường". Bấm "Lên đường" hoặc "Tiếp tục chuyến đi" thì game âm thầm tạo tài khoản khách, không có chữ nào báo.
- **Trạng thái (7):** (1) một mình, thuật sĩ 4 bước; (2) một mình, có chuyến dở: thẻ chuyến dở thay chỗ thuật sĩ; (3) đang mở nhân vật: mọi thứ khác bị giấu, chỉ còn phần nhân vật và 3 nút cuối; (4) đang mở phòng nhóm: phần giữa thành phòng nhóm; (5) đã vào nhóm và phòng đã xuất phát: có băng nhóm, mất nút "👥 Đi nhóm"; (6) game không được cài phần chơi mạng: nút "👥 Đi nhóm" mờ, dưới có "Chơi nhóm chưa được cấu hình. Bạn vẫn có thể đi một mình."; (7) hộ chiếu hoặc kỷ vật đang mở đè lên: khung chuẩn bị nằm dưới và bị khoá.
- **Ưu tiên:** đầu tiên là việc của bước hiện tại và nút đi tiếp. Thứ hai là "👥 Đi nhóm". Phụ: nhân vật, hộ chiếu, kỷ vật. Có thể giấu bớt: ngôn ngữ.
- **Ràng buộc khi vẽ:** thứ tự từ trên xuống hiện nay: ngôn ngữ, đầu trang, băng nhóm, vùng cuộn (thẻ quay lại đoàn, rồi thẻ chuyến dở HOẶC thuật sĩ kèm hàng nút bước), "👥 Đi nhóm", "Nhân vật", hàng "Hộ chiếu và tài khoản" + "Kỷ vật". Dòng dưới tiêu đề 67 ký tự. Câu chưa cấu hình 57 ký tự (EN 60). Phía sau hộp là cảnh 3D thật, kèm bản đồ nhỏ, đồng hồ, đồng hồ tốc độ, 4 vòng chỉ số, chân trang và cả dòng báo tụt lại của nhóm: tất cả vẫn hiện sau lớp phủ, chỉ ví tiền, hàng nút ghim và dòng báo quán phía trước là được giấu.
- **Chỗ dở hiện nay:** ở 1280×720, đầu trang, "👥 Đi nhóm" và ba nút cuối chiếm hơn nửa hộp, chỉ còn khoảng 235 px để cuộn nội dung chính; hai nút VI, EN chiếm nguyên một hàng; các mảnh bảng điều khiển lòi ra quanh hộp.

### 2.2 Thanh 4 bước (`PrepScreen`, `prep-steps`)

- **Khi nào hiện / đóng:** hiện cùng thuật sĩ. Không hiện khi có thẻ chuyến dở, khi mở nhóm hoặc mở nhân vật.
- **Chữ thật:** "Độ khó" · "Thuê xe & bảo dưỡng" · "Xếp balo" · "Xác nhận ngân sách". Mỗi nút viết dạng số, dấu chấm giữa, tên: 1 · Độ khó. Tên bước còn lặp lại làm tiêu đề nội dung.
- **Dữ liệu hiện ra:** số bước 1 đến 4, bước đang đứng.
- **Người chơi làm được:** bấm về bước TRƯỚC. Không bấm nhảy tới trước được. Quay về không mất lựa chọn đã làm.
- **Trạng thái (4):** (1) bước đang đứng; (2) bước đã qua: bấm được; (3) bước chưa tới: mờ, không có chữ giải thích; (4) đang tải thời tiết: cả 4 đều mờ.
- **Ưu tiên:** đang ở bước nào. Tên các bước khác là phụ.
- **Ràng buộc khi vẽ:** 4 mục cố định. Tên dài nhất 19 ký tự ("Thuê xe & bảo dưỡng").
- **Chỗ dở hiện nay:** thanh này nằm TRONG vùng cuộn nên cuộn xuống là mất, ở bước 2 đến 4 không còn thấy mình đang ở đâu; nút "Tiếp theo" cũng có thể nằm dưới mép.

### 2.3 Băng nhóm trên màn chuẩn bị (`GroupBanner`)

- **Khi nào hiện / đóng:** hiện từ lúc chủ phòng bấm "Xuất phát" tới khi mình bấm "Lên đường". Người quay lại đoàn thì vào đi luôn, không thấy băng này.
- **Chữ thật:** "Phòng {code} · {count} người" · nút "Rời phòng".
- **Dữ liệu hiện ra:** mã 6 ký tự, số người đang có trong phòng 1 đến 10. Ví dụ: Phòng AB7KQ2 · 3 người (mã ví dụ, đúng bộ chữ cho phép).
- **Người chơi làm được:** "Rời phòng": rời và tải lại trang NGAY, không hỏi lại. Bản lưu chuyến đi một mình vẫn còn nguyên.
- **Trạng thái (1):** (1) đang trong phòng. Số người đổi khi có người rời.
- **Ưu tiên:** mã phòng và số người là phụ so với việc chuẩn bị; "Rời phòng" không được dễ bấm nhầm.
- **Ràng buộc khi vẽ:** một dòng, không có tên từng người.
- **Chỗ dở hiện nay:** không cho biết ai đã lên đường, ai còn đang chuẩn bị; ở giai đoạn này không mở được chat (tin mới chỉ loé lên phía SAU lớp phủ); "Rời phòng" không hỏi lại.

### 2.4 Nút "Kỷ vật" và tủ kỷ vật mở từ màn chuẩn bị (`KeepsakeCabinetDialog`)

Chi tiết tủ kỷ vật nằm ở phần kiểm kê đồ mang theo (C). Ở đây chỉ ghi phần thuộc màn chuẩn bị.

- **Khi nào hiện / đóng:** bấm "Kỷ vật" ở hàng nút cuối. Đóng bằng nút "Đóng" hoặc Esc.
- **Chữ thật:** "Kỷ vật" · "Đóng" · "Đã giữ {count}/{total} kỷ vật" · "Kỷ vật cùng bạn trên những chặng đường." · các kệ "Xe", "Balo", "Cổ tay", "Cổ", "Đầu", "Khung ảnh" · món chưa có: "Nhận từ nhiệm vụ “{quest}”" · nút "Đeo", "Tháo", "Dán", "Gỡ", "Dùng khi chụp ảnh" · tủ trống: "Tủ còn trống. Ghé các điểm dừng, nghe lời nhờ và giúp một tay — mỗi kỷ vật sẽ nhắc bạn về một cuộc gặp."
- **Dữ liệu hiện ra:** 9 kỷ vật từ nhiệm vụ: Sticker Km 0, Móc khoá quả còn, Vòng tay chỉ màu, Khăn thổ cẩm, Sticker Cột cờ, Khung ảnh hoàng hôn, Khung ảnh cũ, Nón lá, Hoa cài mũ. Thêm kệ "Kỷ vật mini game" (tối đa 4 món, chỉ hiện khi đã có).
- **Người chơi làm được:** đeo, tháo kỷ vật; thấy ngay trên nhân vật 3D. Miễn phí. Lưu trên máy, dùng cho chuyến sắp tới.
- **Trạng thái (3):** (1) tủ trống; (2) có vài món; (3) món đang đeo.
- **Ưu tiên:** món đang đeo, rồi tới món đã có, rồi món còn thiếu và cách lấy.
- **Ràng buộc khi vẽ:** hộp này đè lên màn chuẩn bị, phần chuẩn bị bị khoá. Chỉ một khung 3D nhân vật được chạy cùng lúc: mở tủ thì khung 3D ở phần nhân vật tắt.
- **Chỗ dở hiện nay:** nút nằm lẫn với "Hộ chiếu và tài khoản", không cho biết đã có bao nhiêu món.

---

## 3. Chuyến dở

### 3.1 Thẻ "Bạn đang có chuyến đi dở" (`PrepScreen`, `resume-card`)

- **Khi nào hiện / đóng:** hiện khi máy có bản lưu chuyến một mình hợp lệ và chưa kết thúc, và không đang ở trong nhóm. Mất khi bấm tiếp tục, hoặc xác nhận đi chuyến mới. Bản lưu hỏng hoặc quá cũ thì game im lặng bỏ qua, không báo.
- **Chữ thật:** "Bạn đang có chuyến đi dở" · "Ngày {day} {hour}:{minute}" · nhãn "Độ khó" rồi tên độ khó · nút "Tiếp tục chuyến đi" · nút "Đi chuyến mới". Nếu không mở lại được: "Chưa thể tiếp tục chuyến cũ. Bạn có thể chuẩn bị chuyến mới nhé."
- **Dữ liệu hiện ra:** một dòng duy nhất, ví dụ thật trên ảnh chụp: 0.1 km · Ngày 1 07:00 · Độ khó: Phượt thủ. Km là km trên đoạn đường đang đứng. [chỉ có trong code] Bản lưu còn có: xe, mùa, tiền, xăng, đồ trong balo, việc đang nhận, độ mòn xe. Chưa thứ nào được cho xem.
- **Người chơi làm được:** "Tiếp tục chuyến đi" (nút chính, được chọn sẵn): vào đi ngay đúng chỗ cũ, bỏ qua cả 4 bước. "Đi chuyến mới": sang câu hỏi lại (mục 3.2).
- **Trạng thái (3):** (1) có chuyến dở; (2) không có: không hiện, thuật sĩ hiện thẳng; (3) mở lại bị từ chối: thẻ biến mất, thuật sĩ hiện ra kèm câu lỗi đỏ.
- **Ưu tiên:** nút tiếp tục, rồi đang ở đâu và ngày mấy. Độ khó là phụ.
- **Ràng buộc khi vẽ:** khi thẻ này hiện thì KHÔNG có 4 bước. Có thể hiện CÙNG LÚC với thẻ quay lại đoàn (thẻ đoàn nằm trên). Chỉ có 1 chỗ lưu cho chuyến một mình. Câu lỗi dài 64 ký tự.
- **Chỗ dở hiện nay:** không có hình, không có tên nơi đang đứng, chỉ một dòng chữ nhỏ; km dễ hiểu nhầm là tổng quãng đường.

### 3.2 Hỏi lại trước khi bỏ chuyến cũ (`PrepScreen`, `confirmNew`)

- **Khi nào hiện / đóng:** thay hai nút của thẻ 3.1 ngay sau khi bấm "Đi chuyến mới". Đóng khi bấm một trong hai nút.
- **Chữ thật:** "Chuyến cũ sẽ bị xoá" · "Xác nhận" · "Huỷ".
- **Dữ liệu hiện ra:** dòng thông tin chuyến cũ vẫn còn phía trên.
- **Người chơi làm được:** "Xác nhận" (nút chính, được chọn sẵn): XOÁ VĨNH VIỄN bản lưu, mở thuật sĩ ở bước 1. "Huỷ": về thẻ 3.1.
- **Trạng thái (1):** (1) đang hỏi.
- **Ưu tiên:** câu cảnh báo xoá.
- **Ràng buộc khi vẽ:** nằm ngay trong thẻ, không phải hộp nổi. EN 29 ký tự.
- **Chỗ dở hiện nay:** nút xoá lại là nút nổi bật nhất và được chọn sẵn, bấm Enter hai lần liền là mất chuyến.

### 3.3 Thẻ "Quay lại đoàn" (`GroupRejoinCard`)

- **Khi nào hiện / đóng:** hiện khi máy có bản lưu chuyến nhóm chưa kết thúc, phần chơi mạng dùng được, và chưa ở trong phòng nào. Mất khi vào lại được đoàn hoặc bấm bỏ.
- **Chữ thật:** "Quay lại đoàn {code}" · "Tên của bạn" · nút "Quay lại đoàn" · nút "Bỏ chuyến nhóm" · lúc chờ "Đang kết nối…" · lỗi: "Không tìm thấy đoàn nữa (phòng đã hết hạn). Bạn có thể bỏ chuyến nhóm này." · "Chưa xoá được bản lưu nhóm, bạn thử lại nhé." · "Chưa thể tiếp tục chuyến cũ. Bạn có thể chuẩn bị chuyến mới nhé." · cộng mọi câu lỗi của nhóm ở mục 9.1.
- **Dữ liệu hiện ra:** mã đoàn; một dòng dạng km {số} · Ngày {day} {hour}:{minute} (chữ km đứng TRƯỚC số); ô tên điền sẵn tên lần trước, tối đa 16 ký tự.
- **Người chơi làm được:** sửa tên · "Quay lại đoàn" (nút chính): vào lại phòng và chạy tiếp đúng chỗ cũ · "Bỏ chuyến nhóm": xoá bản lưu nhóm NGAY, không hỏi lại.
- **Trạng thái (5):** (1) sẵn sàng; (2) đang kết nối: ô tên và hai nút đều khoá; (3) lỗi phòng hết hạn (phòng sống 24 giờ từ lúc tạo); (4) lỗi mạng hoặc tên; (5) không xoá được.
- **Ưu tiên:** đoàn nào và nút quay lại.
- **Ràng buộc khi vẽ:** nằm trên thẻ chuyến dở, hoặc trên thuật sĩ. Chỉ có 1 chỗ lưu nhóm: đi nhóm mới thì bản lưu cũ bị đè, không báo. Câu lỗi dài nhất 74 ký tự (EN 85).
- **Chỗ dở hiện nay:** ở màn 720 px hai nút bị cắt mất nửa; "Bỏ chuyến nhóm" không hỏi lại; tên thẻ và tên nút giống nhau.

---

## 4. Bước 1: Độ khó và mùa

### 4.1 Ba thẻ độ khó (`PrepScreen`, bước 1)

- **Khi nào hiện / đóng:** bước đầu của thuật sĩ. Rời bước bằng "Tiếp theo".
- **Chữ thật:** "Thư giãn" với "Thong thả ngắm cảnh, không lo hỏng xe." · "Phượt thủ" với "Cân bằng ngân sách, sức lực và hành trình." · "Thật" với "Tiêu hao cao, nhiều thử thách, không đi nhanh."
- **Dữ liệu hiện ra:** mỗi thẻ có: hình (🌼, 🏕, ⛰), tên, câu tả, tiền mang theo. Phần còn lại của bảng dưới đây người chơi KHÔNG được xem trước:

| | Thư giãn 🌼 | Phượt thủ 🏕 | Thật ⛰ |
|---|---|---|---|
| Tiền mang theo **[đang hiện]** | 3.000.000 đ | 2.000.000 đ | 1.500.000 đ |
| Hao xăng (so với chuẩn) [chỉ có trong code] | × 0,8 | × 1 | × 1,25 |
| Hao thể lực [chỉ có trong code] | × 0,5 | × 1 | × 1,3 |
| Đói, khát nhanh [chỉ có trong code] | × 0,6 | × 1 | × 1,2 |
| Xe mòn [chỉ có trong code] | × 0,5 | × 1 | × 1,5 |
| Hỏng xe [chỉ có trong code] | không bao giờ | × 1 | × 2 |
| Hết xăng [chỉ có trong code] | không thể (luôn chừa 0,4 L) | có | có |
| Tự lái (phím L) [chỉ có trong code] | có | có | KHÔNG |
| Đi nhanh [chỉ có trong code] | có | có | KHÔNG |
| Hỗ trợ giữ làn [chỉ có trong code] | có | không | không |
| Mép vực [chỉ có trong code] | rào mềm, không rơi | rơi được: cứu hộ 150 phút, 400.000 đ | rơi được: cứu hộ 240 phút, 900.000 đ; đang bị thương nặng mà rơi lần nữa là HẾT chuyến |
| Sự kiện dọc đường [chỉ có trong code] | khoảng 30 km một lần | khoảng 18 km một lần | khoảng 12 km một lần |

- **Người chơi làm được:** chọn 1 trong 3. Miễn phí, đổi lúc nào cũng được trước khi lên đường. Sau khi lên đường không đổi được nữa.
- **Trạng thái (3):** (1) mặc định "Phượt thủ" được chọn sẵn; (2) đang chọn thẻ khác; (3) đi nhóm: cả ba thẻ khoá, thẻ của phòng vẫn sáng, KHÔNG có chữ giải thích vì sao khoá.
- **Ưu tiên:** tên, câu tả, tiền mang theo. Khác biệt lớn (không hỏng xe, không tự lái, rơi vực) đang bị giấu dù ảnh hưởng nhiều nhất.
- **Ràng buộc khi vẽ:** đúng 3 thẻ. Câu tả dài nhất 46 ký tự. Số tiền dài nhất 11 ký tự (3.000.000 đ).
- **Chỗ dở hiện nay:** ba thẻ giống hệt nhau về hình thức, hình chỉ là một biểu tượng; ở điện thoại biểu tượng cũng mất; hai câu "không đi nhanh" và "không lo hỏng xe" không nói rõ được mất gì.

### 4.2 Chọn mùa (`SeasonPicker`)

- **Khi nào hiện / đóng:** dưới ba thẻ độ khó khi đi một mình. Dùng lại y hệt trong thẻ "Tạo phòng" của nhóm. Khi đã vào nhóm thì thay bằng một dòng chữ chỉ đọc.
- **Chữ thật:** nhãn "Mùa chuyến đi". Sáu mùa (tên, tháng, câu tả):
  1. "Hoa đào, hoa mận" · "Tháng 1–3" · "Hoa đào nở · rét, nhiều sương · ăn nghỉ đắt hơn dịp Tết"
  2. "Mùa nước đổ" · "Tháng 4–6" · "Ruộng loang nước · mưa thường hơn, sương nhẹ"
  3. "Hè lúa xanh" · "Tháng 7–8" · "Lúa xanh rì · mưa nhiều nhất, đường dễ trơn"
  4. "Mùa lúa chín" · "Tháng 9" · "Ruộng vàng óng · mưa vừa, sương nhẹ"
  5. "Tam giác mạch" · "Tháng 10–11" · "Hoa phủ triền đồi · ít mưa · ăn nghỉ đắt hơn mùa hội"
  6. "Hoa cải vàng" · "Tháng 12" · "Hoa cải vàng · rét, nhiều sương · giá ngủ cao hơn"
- **Dữ liệu hiện ra:** tên, tháng, câu tả. Số thật phía sau (chưa hiện):

| Mùa | Khả năng mưa | Sương | Rét làm mệt thêm | Giá ngủ | Giá ăn | Màu đất, ruộng, cây trong game | Hoa, nước |
|---|---|---|---|---|---|---|---|
| Hoa đào, hoa mận | 15% | × 1,3 | × 1,15 | × 1,3 | × 1,1 | #c3b78d #8dbb83 #6f9d69 #4f8152 | hoa đào #ef9aa8 |
| Mùa nước đổ | 35% | × 1 | × 1 | × 1 | × 1 | #90aa78 #83abc0 #a6c7d2 #47784f | ruộng loang nước |
| Hè lúa xanh | 50% | × 1 | × 1 | × 1 | × 1 | #78a65d #39834c #236b3d #356b42 | không |
| Mùa lúa chín | 25% | × 1 | × 1 | × 1 | × 1 | #b4a77a #d8ae3e #efcb59 #587347 | không |
| Tam giác mạch | 15% | × 1 | × 1 | × 1,4 | × 1,2 | #a9a080 #9a805d #b39a70 #64704b | hoa #d98cae #a967a3 #f1e4e7 |
| Hoa cải vàng | 10% | × 1,3 | × 1,2 | × 1,2 | × 1 | #c3ba94 #b5c99a #d4dfb3 #59714d | hoa #f0d447 |

- **Người chơi làm được:** chọn 1 trong 6. Miễn phí. Đổi mùa làm đổi màu cảnh, tỉ lệ mưa, giá ăn ngủ, và khoá hoặc mở ô thời tiết thật ở bước 4.
- **Trạng thái (4):** (1) mặc định là mùa của THÁNG HIỆN TẠI trên máy (tháng 12 → "Hoa cải vàng"); (2) chọn mùa khác; (3) đang kết nối phòng: khoá cả sáu; (4) trong nhóm: chỉ đọc, dạng "Mùa chuyến đi" · tên · tháng, xuống dòng là câu tả.
- **Ưu tiên:** tên mùa và cảnh đặc trưng. Tháng và ghi chú giá là phụ.
- **Ràng buộc khi vẽ:** đúng 6 mục. Câu tả dài nhất 55 ký tự (EN 68). Tên dài nhất 16 ký tự (EN 22: Yellow mustard flowers). Nằm trong thẻ hẹp ở phòng nhóm nên phải chạy được với 2 cột, và 1 cột ở điện thoại. Màu trong bảng là màu cảnh thật, dùng được để vẽ ô mùa.
- **Chỗ dở hiện nay:** chỉ là nút tròn kèm chữ, không có hình mùa nào; ở màn 720 px bị cắt ngang; "Mùa nước đổ" có nền xanh sẵn (do một luật CSS theo thứ tự) nên trông như đang được chọn.

---

## 5. Bước 2: Thuê xe và bảo dưỡng

### 5.1 Ba thẻ xe (`PrepScreen`, bước 2)

- **Khi nào hiện / đóng:** bước 2. Người NGỒI SAU trong một cặp không thấy phần này (xem 5.3).
- **Chữ thật:** "Wave 110" với "Tiết kiệm xăng · Tốc độ vừa phải" · "Exciter 150" với "Nhanh, tăng tốc tốt · Tốn xăng hơn" · "XR150" với "Leo dốc tốt, bền bỉ · Giá thuê cao" · đơn vị "km/h".
- **Dữ liệu hiện ra:**

| | Wave 110 | Exciter 150 | XR150 |
|---|---|---|---|
| Tốc độ tối đa **[đang hiện]** | 60 km/h | 80 km/h | 70 km/h |
| Giá thuê cả chuyến **[đang hiện]** | 300.000 đ | 500.000 đ | 900.000 đ |
| Mỗi người trả khi đi đôi **[đang hiện ở thẻ cặp]** | 150.000 đ | 250.000 đ | 450.000 đ |
| Tăng tốc [chỉ có trong code] | 1,5 | 2,2 | 1,9 |
| Bị dốc ghìm lại [chỉ có trong code] | 3 | 3 | 2 (leo khoẻ nhất) |
| Hao xăng [chỉ có trong code] | × 1 | × 1,25 | × 1,35 |
| Mòn xe [chỉ có trong code] | × 1 | × 1 | × 0,7 (bền nhất) |

  Bình xăng cả ba đều 4 L, nhận xe lúc đầy bình. Dòng chính trên thẻ viết: 60 km/h · 300.000 đ.
- **Người chơi làm được:** chọn 1 trong 3 xe. Tiền trừ khi bấm "Lên đường". Xe không đổi được trong chuyến (trừ khi xuống xe đi bộ rồi thuê lại, mục 13.3).
- **Trạng thái (2):** (1) mặc định Wave 110; (2) chọn xe khác. Trong một cặp, người lái đổi xe thì người ngồi sau thấy ngay.
- **Ưu tiên:** giá và tốc độ, rồi điểm mạnh, điểm yếu.
- **Ràng buộc khi vẽ:** đúng 3 xe. Câu tả dài nhất 34 ký tự. Cả ba xe đang dùng chung một hình 🛵, game chưa có hình riêng từng xe trong giao diện.
- **Chỗ dở hiện nay:** không thấy được chênh lệch xăng, leo dốc, độ bền bằng hình; không hiện tiền còn lại nên phải tự nhẩm.

### 5.2 Bảo dưỡng 4 bộ phận (`PrepScreen`, `prep-maintenance`)

- **Khi nào hiện / đóng:** dưới ba thẻ xe, bước 2. Người ngồi sau không thấy.
- **Chữ thật:** "Lốp" · "Phanh" · "Xích" · "Nhớt" · nhãn ô chọn "Bảo dưỡng" kèm giá.
- **Dữ liệu hiện ra:** mỗi dòng: tên · phần trăm còn tốt, thanh, ô chọn kèm giá. Phần trăm là số ngẫu nhiên 70 đến 100 cho từng bộ phận, cố định theo mã chuyến đi. Ví dụ một dòng: Lốp · 84% (số ví dụ trong khoảng thật).

| Bộ phận | Giá [đang hiện] |
|---|---|
| Lốp | 80.000 đ |
| Phanh | 60.000 đ |
| Xích | 70.000 đ |
| Nhớt | 100.000 đ |
| Cả bốn (tính ra, đang KHÔNG hiện) | 310.000 đ |

- **Người chơi làm được:** tích hoặc bỏ tích từng bộ phận. Tích vào là số nhảy thành 100% ngay. Tiền trừ khi lên đường.
- **Trạng thái (2):** (1) chưa tích: phần trăm thật; (2) đã tích: 100%.
- **Ưu tiên:** bộ phận nào yếu nhất và giá của nó.
- **Ràng buộc khi vẽ:** đúng 4 dòng. Ở độ khó "Thư giãn" xe không bao giờ hỏng, nhưng phần này vẫn hiện y nguyên, không có lời nhắc nào.
- **Chỗ dở hiện nay:** không nói bộ phận yếu thì hậu quả gì; không cộng tiền; thanh mảnh và cùng một màu dù cao hay thấp.

### 5.3 Thẻ "Xe của cặp" (`PrepScreen`, `tandem-bike`)

- **Khi nào hiện / đóng:** chỉ khi đã ghép đôi trong phòng chờ. Hiện ở bước 2 và bước 4, cho cả hai người.
- **Chữ thật:** 🛵 "Xe của cặp" · "Chờ {name} chọn xe" · "Chia đôi: bạn trả {share} / tổng {total}".
- **Dữ liệu hiện ra:** tên xe, phần mình trả, tổng giá. Ví dụ: Wave 110 · Chia đôi: bạn trả 150.000 đ / tổng 300.000 đ.
- **Người chơi làm được:** người lái: đổi xe bằng ba thẻ xe. Người ngồi sau: không chọn được gì, chỉ xem.
- **Trạng thái (3):** (1) người lái: thẻ này + ba thẻ xe + bảo dưỡng (người lái trả hết tiền bảo dưỡng); (2) người ngồi sau, chưa nhận được tin về xe: chỉ có câu chờ, nút "Tiếp theo" mờ. Thường chỉ là một thoáng chờ mạng, vì máy người lái gửi luôn xe đang chọn (lúc đầu là Wave 110) ngay khi vào màn chuẩn bị rồi gửi lại mỗi 5 giây; (3) người ngồi sau, đã có xe: tên xe và phần tiền, không có thẻ xe, không có bảo dưỡng. Người lái đổi xe thì tên và số tiền này tự đổi theo.
- **Ưu tiên:** mình phải trả bao nhiêu; đang chờ ai.
- **Ràng buộc khi vẽ:** với người ngồi sau, bước 2 gần như trống, cần có gì đó để xem. Câu chờ chỉ cần một dòng nhỏ, KHÔNG cần cả một màn chờ. Người ngồi sau có thể đi tiếp và lên đường ngay cả khi người lái còn đang đổi xe. Tên người tối đa 16 ký tự. Câu chia tiền dài 44 ký tự khi điền số. EN của câu chờ dài 35 ký tự.
- **Chỗ dở hiện nay:** người ngồi sau thấy một bước trống trơn; không phân biệt được "bạn kia đã chốt xe" với "bạn kia còn đang chọn".

---

## 6. Bước 3: Xếp balo

### 6.1 Tổng thể tích và cân nặng (`PackTotals`)

- **Khi nào hiện / đóng:** đầu bước 3, và lặp lại ở bước 4 dưới bảng tiền.
- **Chữ thật:** "Thể tích" · "Cân nặng" · đơn vị "L", "kg".
- **Dữ liệu hiện ra:** hai dòng kèm thanh: Thể tích 0.0 / 40 L, Cân nặng 0.0 / 15 kg (một số lẻ, dấu chấm).
- **Người chơi làm được:** chỉ xem.
- **Trạng thái (3):** (1) trống; (2) đang xếp; (3) đầy cân: bấm thêm là bị từ chối, thanh KHÔNG đổi màu.
- **Ưu tiên:** cân nặng, vì đó mới là thứ chạm giới hạn.
- **Ràng buộc khi vẽ:** (tính ra) mang tối đa mọi món = 23 món, 34 L, 20,3 kg, 1.535.000 đ. Nghĩa là ở màn này KHÔNG BAO GIỜ chạm giới hạn 40 L, chỉ chạm 15 kg. Trong chuyến còn có hàng nhận hộ của nhiệm vụ cộng thêm vào balo (phần C).
- **Chỗ dở hiện nay:** hai thanh ngang nhau, không báo sắp đầy.

### 6.2 Mười món đồ (`PrepScreen`, `prep-items`)

- **Khi nào hiện / đóng:** bước 3.
- **Chữ thật:** tên món ở bảng dưới. Nút "−" và "+" ([ẩn] "Bớt" / "Thêm" cộng tên món). Câu từ chối ở CUỐI trang: "Đã đủ số lượng tối đa." · "Balo vượt giới hạn cân nặng." · "Balo vượt giới hạn thể tích." · "Không tìm thấy vật phẩm."
- **Dữ liệu hiện ra:** hình, tên, giá · thể tích · cân nặng, số lượng đang mang. Cột "Dùng làm gì" và "Tối đa" [chỉ có trong code], KHÔNG hiện ở màn này:

| Món | Giá | Thể tích | Nặng | Tối đa | Dùng làm gì |
|---|---|---|---|---|---|
| ☔ "Áo mưa bộ" | 60.000 đ | 2 L | 0,5 kg | 1 | tự có tác dụng: trời mưa không bị mệt thêm × 1,5 |
| 🛞 "Bộ vá săm" | 80.000 đ | 1 L | 0,6 kg | 3 | dùng 1 lần: tự vá săm 20 phút, thay vì 150.000 đ và 45 phút |
| 🔧 "Bộ dụng cụ" | 150.000 đ | 2 L | 1,5 kg | 2 | dùng 1 lần: tự nối xích 30 phút, thay vì 300.000 đ và 90 phút; chỉnh phanh nhanh hơn |
| ⛽ "Can xăng 1 L" | 45.000 đ | 1,5 L | 1,2 kg | 3 | dùng 1 lần: thêm 1 L xăng |
| 💧 "Nước 1,5 L" | 15.000 đ | 1,5 L | 1,6 kg | 4 | dùng 1 lần: thêm 40 nước |
| 🍙 "Lương khô" | 30.000 đ | 1 L | 0,4 kg | 5 | dùng 1 lần: thêm 25 độ no, 5 thể lực |
| 🧥 "Áo ấm" | 250.000 đ | 6 L | 1,2 kg | 1 | mở thêm lựa chọn khi gặp sương ở Mã Pí Lèng |
| 🩹 "Túi cứu thương" | 70.000 đ | 1 L | 0,3 kg | 2 | dùng 1 lần: bớt 1 mức bị thương, thêm 15 thể lực |
| 🔋 "Sạc dự phòng" | 200.000 đ | 0,5 L | 0,4 kg | 1 | mở thêm lựa chọn ở ngã rẽ: xem bản đồ điện thoại, đỡ mất 15 phút |
| 📷 "Máy ảnh" | 0 đ | 1 L | 0,8 kg | 1 | mở thêm lựa chọn "chụp ảnh cùng" ở vài sự kiện. KHÔNG cần món này để dùng chế độ chụp ảnh (phím P) |

- **Người chơi làm được:** thêm, bớt từng món. Tiền chỉ trừ khi lên đường.
- **Trạng thái (4):** (1) số 0: nút "−" mờ; (2) đang mang 1 món trở lên; (3) đã tối đa: nút "+" vẫn sáng, bấm mới báo; (4) đầy cân: nút "+" vẫn sáng, bấm mới báo.
- **Ưu tiên:** món dùng để làm gì và giá. Thể tích là phụ (không bao giờ chạm trần).
- **Ràng buộc khi vẽ:** đúng 10 món, không cuộn ngang. Tên dài nhất 14 ký tự. Dòng số dài nhất kiểu 250.000 đ · 6 L · 1.2 kg. Đi nhóm và đi đôi: mỗi người một balo riêng, balo người ngồi sau cộng cân vào xe chung.
- **Chỗ dở hiện nay:** không nói món dùng làm gì; không nói tối đa mấy; câu từ chối nằm cuối trang nên thường không thấy; không hiện tiền còn lại ở bước này.

  Bốn câu về balo KHÔNG hiện ở màn này mà ở balo trong lúc đi (phần C): "Balo đang trống." · "Tự động có tác dụng khi mang theo" · "Không có đồ này trong balo." · "Đồ này có tác dụng thụ động."

---

## 7. Bước 4: Xác nhận ngân sách

### 7.1 Bảng tiền và nút lên đường (`PrepScreen`, bước 4)

- **Khi nào hiện / đóng:** bước cuối. Bấm "Lên đường" thì cả màn chuẩn bị đóng, xe đứng ở TP Hà Giang.
- **Chữ thật:** "Thuê xe" · "Bảo dưỡng" · "Đồ mang theo" · "Tiền còn lại" · "Mã chuyến đi" · lỗi "Không đủ tiền. Hãy điều chỉnh hành trang." · nút "Lên đường" + " →".
- **Dữ liệu hiện ra:** 4 dòng tiền, ví dụ thật trên ảnh chụp: Thuê xe 300.000 đ, Bảo dưỡng 80.000 đ, Đồ mang theo 90.000 đ, Tiền còn lại 1.530.000 đ. Rồi hai thanh balo (6.1). Rồi mã chuyến đi, số tối đa 10 chữ số, ví dụ 4226914412. Nếu là một cặp thì có thêm thẻ "Xe của cặp" ở trên.
- **Người chơi làm được:** "Lên đường": trừ tiền, bắt đầu lúc Thứ bảy 07:00 ngày 1, bình đầy 4 L, thể lực 100, độ no 80, nước 80, đóng luôn dấu hộ chiếu TP Hà Giang (chỉ có tiếng, không có hình). Quay lại các bước trước để sửa.
- **Trạng thái (4):** (1) đủ tiền; (2) thiếu tiền: "Tiền còn lại" thành số âm màu đỏ, câu lỗi đỏ, nút "Lên đường" mờ; (3) đang tải thời tiết (mục 7.2): chỉ thanh 4 bước, "Quay lại", "Lên đường" và ô thời tiết mờ, các nút khác (ngôn ngữ, nhóm, nhân vật, hộ chiếu, kỷ vật) vẫn bấm được; (4) người ngồi sau: KHÔNG có dòng "Bảo dưỡng", dòng "Thuê xe" chỉ là phần của mình.
- **Ưu tiên:** tiền còn lại, rồi nút lên đường. Mã chuyến đi là phụ, có thể giấu.
- **Ràng buộc khi vẽ:** (tính ra) XR150 + bảo dưỡng cả bốn = 1.210.000 đ: ở độ khó "Thật" chỉ còn 290.000 đ cho đồ, dễ thiếu tiền; ở "Thư giãn" không bao giờ thiếu. Người chơi không nhập hay chép mã chuyến đi vào đâu được, nó chỉ để xem.
- **Chỗ dở hiện nay:** đây là lần ĐẦU TIÊN người chơi thấy tổng tiền; giống hoá đơn khô, không có gì tạo cảm giác sắp lên đường; không tóm tắt mùa, độ khó, xe đã chọn.

### 7.2 Dùng thời tiết thật (`PrepScreen`, `weather-toggle`)

- **Khi nào hiện / đóng:** ô chọn trên bảng tiền ở bước 4, cả khi đi nhóm.
- **Chữ thật:** "Dùng thời tiết thật hôm nay ở Hà Giang" · khi bị khoá: "Chỉ dùng thời tiết thật cho mùa hiện tại: dự báo Open-Meteo là của hôm nay." · đang tải: "Đang tải thời tiết…" · sau khi lên đường, trên đồng hồ trong lúc lái: "Đã dùng thời tiết thật" hoặc "Không lấy được thời tiết thật → dùng kịch bản ngẫu nhiên". Tên thời tiết: "Trời quang", "Mưa", "Sương mù", "Mưa và sương mù".
- **Dữ liệu hiện ra:** không xem trước được hôm nay thời tiết ra sao.
- **Người chơi làm được:** tích hoặc bỏ. Mặc định KHÔNG tích.
- **Trạng thái (5):** (1) chưa tích; (2) đã tích; (3) khoá vì mùa đang chọn không phải mùa hiện tại; (4) đang tải, tối đa 5 giây, sau khi bấm "Lên đường"; (5) tải hỏng: vẫn lên đường, dùng thời tiết ngẫu nhiên.
- **Ưu tiên:** phụ. Chỉ cần nổi khi bị khoá hoặc đang tải.
- **Ràng buộc khi vẽ:** câu giải thích khoá 75 ký tự (EN 90). Câu tải hỏng 56 ký tự, hiện ở đồng hồ góc phải lúc lái.
- **Chỗ dở hiện nay:** là một ô tích trơ trọi; người chơi không hiểu vì sao bị khoá cho tới khi đọc câu dài.

---

## 8. Nhân vật

### 8.1 Chọn nhân vật (`CharacterPicker`)

- **Khi nào hiện / đóng:** bấm "Nhân vật" ở màn chuẩn bị (cả khi đi nhóm, cả khi ở phòng chờ). Đóng bằng chính nút đó, lúc này ghi "Trở lại chuẩn bị". Ở phòng chờ, nếu chủ phòng bấm "Xuất phát" thì phần này tự đóng.
- **Chữ thật:** "Nhân vật" · "Lựa chọn được lưu trên máy này." · "Giới tính": "Nam", "Nữ" · "Kiểu tóc" · "Kiểu mũ bảo hiểm" · "Màu áo" · "Màu quần" · "Màu mũ" · [ẩn] "Xem trước nhân vật xoay" và tên màu.
- **Dữ liệu hiện ra:**
  - Tóc cho "Nam": "Tóc húi cua", "Tóc rẽ ngôi", "Tóc dựng", "Tóc xoăn".
  - Tóc cho "Nữ": "Tóc bob", "Tóc đuôi ngựa", "Tóc dài", "Tóc hai búi".
  - Mũ: "Mũ nửa đầu", "Mũ 3/4", "Mũ phượt có kính".
  - 8 màu cho mỗi phần áo, quần, mũ: "Hồng" #f5b5ce, "Đào" #f7c3a8, "Vàng chanh" #ffe5a1, "Xanh bạc hà" #a5d9c2, "Xanh ngọc" #94d9cc, "Xanh da trời" #a9c9f3, "Tím oải hương" #c6b4ed, "Cam san hô" #ff9f8a. Màu đang chọn có dấu ✓.
  - Khung 3D cao 300 px: nhân vật ngồi trên xe, xoay chậm, đang đeo sẵn các kỷ vật đã chọn.
- **Người chơi làm được:** đổi bất cứ lựa chọn nào, thấy ngay trên khung 3D, lưu ngay, không có nút lưu. Miễn phí. Bạn trong nhóm sẽ thấy đúng dáng này trên đường. Vào chuyến rồi thì không đổi được nữa. Màu áo cũng là màu chấm của mình trên bản đồ của bạn.
- **Trạng thái (4):** (1) mặc định: Nam, Tóc húi cua, Mũ 3/4, áo Xanh ngọc, quần Xanh da trời, mũ Cam san hô; (2) đổi giới tính: kiểu tóc nhảy về kiểu đầu của giới đó; (3) khung 3D chưa vẽ xong: chỉ là khoảng trống, không có chữ báo tải (suy ra từ code); (4) đang mở tủ kỷ vật: khung 3D tắt.
- **Ưu tiên:** nhân vật 3D. Rồi giới tính, tóc, mũ. Màu là hàng cuối.
- **Ràng buộc khi vẽ:** 9 nút chữ (2 giới tính, 4 tóc, 3 mũ) và 24 ô màu cùng hiện một lúc. Tên dài nhất 16 ký tự ("Mũ phượt có kính"; EN 20). Tên màu chỉ có ở [ẩn], nên màu và dấu ✓ phải đủ để phân biệt. Không có nút trở về mặc định, không có nút ngẫu nhiên.
- **Chỗ dở hiện nay:** dưới khung 3D là khoảng trống lớn; ở điện thoại khung 3D chiếm hết màn, phải cuộn mới tới lựa chọn nên không thấy kết quả khi đang chọn.

---

## 9. Lập nhóm và phòng chờ

Luật chung của nhóm: tối đa 10 người, một chủ phòng. Phòng sống 24 giờ từ lúc tạo. Phòng đã xuất phát thì người mới KHÔNG vào được nữa. Không chuyển quyền chủ phòng được. Không ai phải bấm "sẵn sàng". Độ khó và mùa chọn lúc tạo phòng, sau đó không sửa được. Tiền ai nấy trả.

### 9.1 Tạo phòng hoặc vào phòng (`GroupLobby`, chưa có phòng)

- **Khi nào hiện / đóng:** bấm "👥 Đi nhóm" ở màn chuẩn bị (cả khi đang có thẻ chuyến dở). Đóng bằng "Quay lại", về đúng chỗ cũ. Esc không làm gì.
- **Chữ thật:** hình "🛵 🌼 🛵" · "Đi cùng nhau nhé!" · "Đặt tên nhỏ, hẹn nhau một chuyến đi lớn." · ô "Tên của bạn" · thẻ "Tạo phòng": "Độ khó" với "Thư giãn", "Phượt thủ", "Thật"; "Mùa chuyến đi" với 6 mùa (mục 4.2); nút "Tạo phòng" · thẻ "Vào phòng": ô "Mã phòng", nút "Vào phòng" · "Quay lại" · lúc chờ "Đang kết nối…".
- **Dữ liệu hiện ra:** tên đã dùng lần trước được điền sẵn, tối đa 16 ký tự. Ô mã tối đa 6 ký tự, tự đổi thành chữ hoa. Mã chỉ gồm chữ cái và số dễ đọc (không có I, O, 0, 1).
- **Người chơi làm được:** nhập tên · chọn độ khó, mùa rồi "Tạo phòng" (thành chủ phòng) · hoặc nhập mã rồi "Vào phòng". Miễn phí. Giới hạn 5 phòng mỗi giờ mỗi người. Bấm khi tên trống hoặc mã thiếu: nút vẫn sáng, bấm xong mới báo lỗi.
- **Trạng thái (13):** (1) mở ra, mặc định "Phượt thủ" và mùa hiện tại; (2) đang kết nối: mọi ô và nút khoá, thêm dòng chờ ở cuối, mỗi bước mạng chờ tối đa 10 giây; rồi 11 lỗi, mỗi lỗi một dòng đỏ ở CUỐI trang: (3) "Bạn nhập tên từ 1 đến 16 ký tự nhé." (4) "Chơi nhóm chưa sẵn sàng, thử lại sau nhé." (5) "Chưa đăng nhập được, bạn thử lại nhé." (6) "Kết nối bị gián đoạn, bạn thử lại nhé." (7) "Mã phòng cần đủ 6 chữ hoặc số hợp lệ nhé." (8) "Không tìm thấy phòng. Bạn kiểm tra lại mã nhé." (9) "Phòng này đã xuất phát rồi. Hẹn chuyến sau nhé!" (10) "Phòng đã đủ 10 người rồi." (11) "Bạn tạo phòng hơi nhanh, đợi một chút nhé." (12) "Chỉ chủ phòng mới có thể cho cả nhóm xuất phát." (13) "Đoàn này chưa xuất phát, bạn vào phòng chờ bằng mã nhé." (chỉ gặp khi quay lại đoàn, mục 3.3).
- **Ưu tiên:** hai lối rõ ràng: rủ bạn (tạo) và được rủ (nhập mã). Độ khó và mùa là phần phụ của lối tạo.
- **Ràng buộc khi vẽ:** một ô tên dùng chung cho cả hai lối. Lối vào phòng chỉ cần một ô 6 ký tự. Câu lỗi dài nhất 55 ký tự (EN 69). Lỗi phải nằm sát chỗ vừa bấm.
- **Chỗ dở hiện nay:** ở 720 px cả hai nút chính nằm dưới mép; thẻ "Vào phòng" gần như trống bên cạnh thẻ "Tạo phòng" rất dài; nút tròn chọn mùa lơ lửng phía trên tên mùa; lỗi hiện tận cuối trang.

### 9.2 Phòng chờ (`GroupLobby`, đã có phòng)

- **Khi nào hiện / đóng:** ngay sau khi tạo hoặc vào phòng. Đóng khi chủ phòng bấm "Xuất phát" (tất cả sang màn chuẩn bị bước 1) hoặc khi mình bấm "Rời phòng" (về màn chuẩn bị một mình).
- **Chữ thật:** "Phòng chờ" · "Gửi mã cho bạn bè để cùng lên đường." · "Mã phòng" · nút "Chép mã" rồi đổi thành "Đã chép" · "Chưa chép được. Bạn có thể chọn mã và chép thủ công." · "{count}/10 người" · nhãn "Chủ phòng" · "bạn" · nút "Xuất phát" · "Chờ chủ phòng xuất phát…" · "Chủ phòng đã rời phòng" · nút "Rời phòng" · lúc chờ "Đang kết nối…".
- **Dữ liệu hiện ra:** mã 6 ký tự chữ đều nét; dòng "Độ khó" · tên độ khó; dòng "Mùa chuyến đi" · tên mùa · tháng; danh sách 1 đến 10 người: 👑 cho chủ phòng, 🌻 cho người khác, tên tối đa 16 ký tự, nhãn "Chủ phòng · bạn" nếu là mình. Chủ phòng đứng đầu, rồi theo thứ tự vào.
- **Người chơi làm được:** chép mã · mời đi đôi (9.3) · chat (9.4) · chủ phòng bấm "Xuất phát" (một mình cũng được, không cần ai sẵn sàng, không hỏi lại) · "Rời phòng" · mở nhân vật, hộ chiếu, kỷ vật ở các nút cuối. Đang ở trong phòng thì KHÔNG đổi tài khoản được.
- **Trạng thái (7):** (1) chủ phòng, một mình; (2) chủ phòng, có bạn; (3) khách, đang chờ; (4) đang xuất phát: khung chat BIẾN MẤT, nút khoá, có "Đang kết nối…"; (5) chủ phòng đã rời: mất nút chép mã, mất nút mời đi đôi, mất nút xuất phát, chỉ còn chat và "Rời phòng", đoàn không thể đi tiếp; (6) chép mã hỏng; (7) lỗi khi xuất phát: dòng đỏ cuối trang, dùng các câu ở 9.1.
- **Ưu tiên:** với chủ phòng: mã phòng, ai đã vào, "Xuất phát". Với khách: đã vào đúng phòng chưa, đang chờ ai.
- **Ràng buộc khi vẽ:** phải chứa được 10 người, mỗi người có thể kèm nút mời đi đôi. "Đã chép" không tự trở lại "Chép mã". Không có liên kết mời, không có mã QR, chỉ có mã chữ. Không có thời gian phòng còn sống.
- **Chỗ dở hiện nay:** ở 720 px danh sách người, chat và "Xuất phát" đều nằm dưới mép; mã phòng chiếm chỗ nhưng nút chép nhỏ; phòng mất chủ là ngõ cụt mà câu báo chỉ là một dòng; không thấy nhân vật của bạn.

### 9.3 Mời đi đôi trong phòng chờ (`GroupLobby`, ghép cặp)

- **Khi nào hiện / đóng:** nút mời nằm cạnh tên mỗi người khác, chỉ khi mình chưa có cặp, chưa gửi hay nhận lời mời nào, và chủ phòng còn trong phòng. Ghép đôi CHỈ làm được ở phòng chờ; vào chuyến rồi không lập cặp mới được (trừ đón bạn đang đi bộ, mục 13.2).
- **Chữ thật:** nút "Mời đi đôi" · "Đi đôi với {name}: ai lái trước?" · "Mình lái trước" · "Bạn ấy lái trước" · "Huỷ" · "Đang chờ {name} trả lời…" · bên nhận: "{name} mời bạn đi đôi · {driver} lái trước" · "Đồng ý" · "Từ chối" · đã ghép: 🛵 "Đi đôi với {name} · {driver} lái trước" · "Huỷ đi đôi".
- **Dữ liệu hiện ra:** tên bạn, ai lái trước.
- **Người chơi làm được:** mời, chọn ai lái trước, huỷ lúc đang chọn (mời đi rồi thì KHÔNG rút lại được), đồng ý, từ chối, huỷ cặp. Ghép đôi thì tiền thuê xe chia đôi.
- **Trạng thái (6):** (1) mời được; (2) đang chọn ai lái trước; (3) đã mời, đang chờ, hết 30 giây tự mất và KHÔNG báo gì, bị từ chối cũng KHÔNG báo gì; (4) nhận được lời mời; (5) đã ghép; (6) không mời được: nút biến mất.
- **Ưu tiên:** lời mời vừa tới. Rồi ai lái trước.
- **Ràng buộc khi vẽ:** mỗi người chỉ có một lời mời đang chờ; lời mời mới tới sẽ thay lời mời cũ; mời người đã có cặp thì bị từ chối tự động. Nhiều cặp trong một phòng được (tính ra tối đa 5 cặp). Người khác trong phòng KHÔNG thấy ai đang đi đôi với ai. Câu dài nhất tới 60 ký tự khi cả hai tên đều dài 16 ký tự (EN 77).
- **Chỗ dở hiện nay:** thẻ lời mời chen giữa danh sách và chat, dễ lỡ; người mời không biết mình bị từ chối hay hết giờ.

### 9.4 Chat trong phòng chờ (`ChatPanel`, `lobby`)

- **Khi nào hiện / đóng:** luôn mở trong phòng chờ, không thu lại được. Mất khi phòng đang xuất phát.
- **Chữ thật:** "Chat nhóm" · khi trống "Gửi lời chào tới cả đoàn nhé!" · ô nhập "Nhắn cho cả đoàn…" · nút "Gửi" · nút nhanh 👍 ⛽ 📸 🛑 😴 ([ẩn] "Emoji nhanh", "Gửi {emoji}", "Tin nhắn nhóm", "Tin nhắn") · "⚠ chưa gửi được" · "Chậm lại chút nhé…".
- **Dữ liệu hiện ra:** tên người gửi, nội dung; tin của mình nằm bên phải, nền xanh nhạt. KHÔNG có giờ gửi. Giữ tối đa 50 tin.
- **Người chơi làm được:** gõ rồi Enter hoặc "Gửi"; bấm một emoji là gửi ngay. Tối đa 5 tin trong 10 giây. Tin dài hơn 120 ký tự bị cắt còn 120 mà KHÔNG báo (ô nhập cho gõ tới 200).
- **Trạng thái (4):** (1) trống; (2) có tin; (3) tin gửi hỏng: dòng đỏ dưới tin đó; (4) gửi quá nhanh: dòng báo 4 giây.
- **Ưu tiên:** phụ, sau danh sách người và nút xuất phát.
- **Ràng buộc khi vẽ:** đang cao cố định 360 px. Tin dài 120 ký tự phải xuống dòng được. Tin trong phòng chờ còn giữ nguyên khi vào chuyến (mục 11.4).
- **Chỗ dở hiện nay:** cao 360 px đẩy nút "Xuất phát" ra khỏi màn.

---

## 10. Hộ chiếu và tài khoản

Chỉ mở được từ màn chuẩn bị. TRONG CHUYẾN KHÔNG CÓ LỐI VÀO.

### 10.1 Mười một dấu hành trình (`PassportScreen`)

- **Khi nào hiện / đóng:** nút "Hộ chiếu và tài khoản" ở màn chuẩn bị. Đóng bằng "Đóng" hoặc Esc. Đè lên màn chuẩn bị.
- **Chữ thật:** "Hộ chiếu và tài khoản" · "Đóng" · "Đã lưu {count} / {total}" · "Đang chờ đồng bộ {count}" · "Chỉ lưu trên máy này {count}" · trên từng dấu: ✿ "Đã lưu", ◇ "Chờ đồng bộ", ◇ "Chỉ trên máy", ◇ "Chưa tới" · "Ngày ghé:" kèm ngày · [ẩn] "Dấu hành trình".
- **Dữ liệu hiện ra:** 11 nơi, đúng thứ tự này. Dấu đóng khi xe tới trong vòng 200 m. Km là khoảng cách trên cung đường, [chỉ có trong code]:

| # | Nơi | Cung | Km |
|---|---|---|---|
| 1 | TP Hà Giang | cung chính (nơi xuất phát) | 0 |
| 2 | Dốc Bắc Sum | cung chính | 28,5 |
| 3 | Cổng trời Quản Bạ | cung chính | 44,5 |
| 4 | Yên Minh | cung chính | 97,2 |
| 5 | Dốc Thẩm Mã | cung chính | 108,6 |
| 6 | Dinh thự họ Vương | cung chính | 128,9 |
| 7 | Phố cổ Đồng Văn | cung chính | 143,1 |
| 8 | Đèo Mã Pí Lèng | cung chính | 154,2 |
| 9 | Mèo Vạc | cung chính (đích) | 165,6 |
| 10 | Cột cờ Lũng Cú | nhánh từ ngã ba Lũng Cú | 16,3 |
| 11 | Du Già | vòng về Hà Giang | 69,8 |

  Ngày là ngày THẬT ngoài đời, dạng 4 thg 12, 2026.
- **Người chơi làm được:** chỉ xem. "Thử lại" hiện khi đang chờ kết nối, khi đồng bộ hỏng, khi không lưu được trên máy, hoặc khi có dấu chưa gắn với tài khoản nào; mờ trong lúc đang đồng bộ. Bấm vào một dấu không ra gì.
- **Trạng thái (10):** bốn trạng thái của một dấu: (1) đã lưu trên máy chủ: vòng tròn xanh nghiêng; (2) chờ đồng bộ: viền gạch; (3) chỉ trên máy: viền gạch; (4) chưa tới: viền chấm. Bốn trạng thái đồng bộ: (5) yên: không chữ; (6) "Đang đồng bộ…"; (7) "Đang chờ kết nối hoặc phiên đăng nhập để đồng bộ."; (8) "Chưa thể đồng bộ dấu." kèm một câu lý do và nút "Thử lại"; tự thử lại sau 2, 5, 15, 30, 60 giây. (9) "Chưa lưu được dấu trên máy; có thể mất khi đóng trang." (10) chưa có dấu nào.
- **Ưu tiên:** mình đã có bao nhiêu dấu, dấu nào vừa có, nơi nào còn thiếu. Chuyện đồng bộ là phụ, chỉ nổi khi hỏng.
- **Ràng buộc khi vẽ:** luôn đúng 11 dấu, tên dài nhất 17 ký tự (EN 20). "Đang chờ đồng bộ {count}" hiện cả khi bằng 0. Các lý do hỏng, dài tới 81 ký tự: "Chờ mạng: chưa kết nối được máy chủ. Dấu vẫn đang chờ đồng bộ." · "Phiên đăng nhập cần được làm mới. Hãy thử lại hoặc đăng nhập lại." · "Máy chủ đang giới hạn yêu cầu. Hãy chờ một chút rồi thử lại." · "Tài khoản chưa có quyền lưu dấu. Hãy liên hệ người quản trị." · "Dữ liệu dấu chưa hợp lệ nên chưa được đồng bộ." · "Tài khoản đã thay đổi. Dấu của tài khoản cũ không được chuyển sang tài khoản mới." · "Bộ nhớ trên máy không khả dụng. Hãy kiểm tra quyền lưu trữ của trình duyệt." · "Dữ liệu hộ chiếu trên máy bị hỏng và không đọc được." · "Không ghi được dữ liệu hộ chiếu trên máy. Hãy kiểm tra dung lượng lưu trữ." · "Chưa cấu hình dịch vụ đồng bộ. Dấu hiện chỉ lưu trên máy."
- **Chỗ dở hiện nay:** khối tài khoản chiếm nửa trên, dấu bị đẩy xuống dưới; mọi dấu giống hệt nhau, không có hình nơi đó; khi đóng dấu trong lúc lái chỉ nghe một tiếng, KHÔNG có gì trên màn.

### 10.2 Khối tài khoản (`PassportScreen`, `passport-account`)

- **Khi nào hiện / đóng:** luôn ở đầu màn hộ chiếu.
- **Chữ thật:** "Tài khoản" · "Khách" hoặc địa chỉ email · nút "Lưu tài khoản" · "Đặt mật khẩu" · "Đăng nhập" · "Đăng xuất" · ghi chú "Tài khoản đồng bộ dấu đã lên máy chủ. Chuyến đi và album vẫn thuộc trình duyệt này, không tự chuyển sang máy khác." · "Đã đặt mật khẩu." · khi đang ở trong phòng: "Hãy rời phòng và kết thúc chuyến đi trước khi đổi tài khoản hoặc đăng xuất." · hộp hỏi của TRÌNH DUYỆT khi đăng xuất mà còn dấu chờ: "Dấu chưa lên máy chủ vẫn giữ trên máy cho tài khoản này. Bạn cần đăng nhập lại đúng tài khoản trên máy này để đồng bộ. Đăng xuất?"
- **Dữ liệu hiện ra:** khách hay email.
- **Người chơi làm được:** khách: "Lưu tài khoản" (gắn email vào tài khoản khách để giữ dấu), "Đăng nhập" (sang tài khoản khác). Đã có email: "Đặt mật khẩu", "Đăng nhập", "Đăng xuất". Miễn phí.
- **Trạng thái (5):** (1) khách; (2) đã đăng nhập; (3) đang tải hoặc đang xử lý: nút mờ; (4) đang ở trong phòng: "Đăng nhập", "Đăng xuất" mờ kèm câu giải thích; (5) vừa đặt mật khẩu xong: câu báo, mất ở lần bấm kế tiếp.
- **Ưu tiên:** phụ. Với khách có dấu, "Lưu tài khoản" là việc đáng nhắc nhất.
- **Ràng buộc khi vẽ:** email có thể rất dài. Ghi chú dài 114 ký tự (EN 122). Hộp hỏi đăng xuất 129 ký tự (EN 131).
- **Chỗ dở hiện nay:** đứng trên cả hộ chiếu, nhiều chữ kỹ thuật; hộp hỏi đăng xuất là hộp thô của trình duyệt.

### 10.3 Ba biểu mẫu tài khoản (`AccountForm`)

- **Khi nào hiện / đóng:** mở ngay trong khối tài khoản khi bấm một trong ba nút. Đóng bằng "Huỷ", Esc, hoặc khi xong.
- **Chữ thật:** tiêu đề và nút gửi trùng tên: "Lưu tài khoản", "Đăng nhập", "Đặt mật khẩu" · ô "Email", "Mật khẩu", "Nhập lại mật khẩu" · ghi chú "Mật khẩu ít nhất 6 ký tự. Chưa có chức năng quên mật khẩu, hãy ghi nhớ mật khẩu." · lúc chờ "Đang xử lý…" · "Huỷ" · cảnh báo khi khách có dấu mà bấm đăng nhập: "Dấu của khách không chuyển sang tài khoản đăng nhập. Bạn có thể không truy cập lại được dấu của khách sau khi mất phiên đăng nhập. Hãy lưu tài khoản khách trước nếu muốn giữ quyền truy cập."
- **Dữ liệu hiện ra:** các ô: "Lưu tài khoản" có 3 ô (email, mật khẩu, nhập lại); "Đăng nhập" có 2 ô (email, mật khẩu); "Đặt mật khẩu" có 2 ô (mật khẩu, nhập lại).
- **Người chơi làm được:** điền rồi gửi. KHÔNG có quên mật khẩu, không có xem mật khẩu, không có đăng nhập bằng mạng xã hội.
- **Trạng thái (17):** (1) lưu tài khoản; (2) đăng nhập, có hoặc không có cảnh báo; (3) đặt mật khẩu; (4) đang xử lý; rồi 13 lỗi, mỗi lúc một câu: (5) "Mật khẩu nhập lại chưa khớp." (6) "Hãy nhập email hợp lệ, có dạng a@b." (7) "Mật khẩu cần ít nhất 6 ký tự và đáp ứng yêu cầu bảo mật của dịch vụ." (8) "Email hoặc mật khẩu chưa đúng." (9) "Email đã có tài khoản. Bạn có thể huỷ và chọn Đăng nhập; dấu của khách không được gộp vào tài khoản đó." (10) "Đã gắn email nhưng chưa đặt được mật khẩu. Bấm “Đặt mật khẩu” để hoàn tất trước khi đăng xuất." (biểu mẫu tự chuyển sang đặt mật khẩu) (11) "Không kết nối được máy chủ. Hãy kiểm tra mạng và thử lại." (12) "Chưa có phiên khách để lưu tài khoản. Hãy kết nối mạng và thử lại." (13) "Phiên tài khoản đã thay đổi. Hãy kiểm tra tài khoản hiện tại trước khi thử lại." (14) "Dịch vụ vẫn yêu cầu xác nhận email, chưa đúng cấu hình tài khoản của trò chơi. Hãy liên hệ người quản trị." (15) "Thao tác quá nhanh. Hãy chờ một chút rồi thử lại." (16) "Chưa cấu hình dịch vụ tài khoản." (17) "Chưa hoàn tất thao tác tài khoản. Hãy thử lại."
- **Ưu tiên:** ô cần điền, rồi cảnh báo mất dấu (chỉ ở đăng nhập).
- **Ràng buộc khi vẽ:** cảnh báo dài 189 ký tự (EN 172), dài nhất trong toàn bộ phần này. Câu lỗi dài nhất 106 ký tự (EN 130).
- **Chỗ dở hiện nay:** cảnh báo quan trọng nhất là một khối chữ dày; mở biểu mẫu là đẩy hộ chiếu xuống sâu hơn nữa.

---

## 11. Nhóm trong lúc đi

Không có bảng danh sách bạn cố định trên màn lái. Bạn bè xuất hiện ở 5 chỗ: chấm trên bản đồ nhỏ, danh sách trong bản đồ lớn, xe 3D kèm bảng tên, dòng báo, và chat.

### 11.1 Báo tụt lại (`GroupLag`)

- **Khi nào hiện / đóng:** hiện khi khoảng cách tới người đi đầu vượt 2,0 km, mất khi còn dưới 1,8 km. Cập nhật 2 lần mỗi giây. Không có phím, không bấm được, không tự tắt. Người đã về đích không bị tính. Mất khi chụp ảnh, xem cảnh ngắn, kết chuyến.
- **Chữ thật:** "Bạn đang tụt lại {km} km so với đoàn" · "{nickname} đang tụt lại {km} km" · phần dư "+{count}".
- **Dữ liệu hiện ra:** km một số lẻ, dấu phẩy. Ví dụ thật trên ảnh chụp: Bạn đang tụt lại 3,0 km so với đoàn.
- **Người chơi làm được:** không gì cả.
- **Trạng thái (4):** (1) không ai tụt; (2) mình tụt; (3) một hoặc hai người tụt: tối đa 2 dòng, mình luôn đứng đầu rồi tới người xa nhất; (4) nhiều hơn hai: dòng thứ hai thêm số dư, ví dụ +3.
- **Ưu tiên:** mình tụt quan trọng hơn bạn tụt.
- **Ràng buộc khi vẽ:** (tính ra) dòng dài nhất khoảng 40 ký tự khi tên 16 ký tự và km ba chữ số. Bạn còn ĐANG CHUẨN BỊ (chưa bấm "Lên đường") được tính là đứng ở TP Hà Giang nên cả đoàn thấy báo người đó tụt lại. Có thể đứng im trên màn rất lâu.
- **Chỗ dở hiện nay:** là một viên chữ giữa màn, đè lên cảnh; báo liên tục mà không cho biết phải làm gì.

### 11.2 Báo bạn gặp chuyện (`FriendEvents`)

- **Khi nào hiện / đóng:** khi một bạn ngã xe hoặc được cứu hộ. Tự mất sau 5 giây.
- **Chữ thật:** "{nickname} vừa ngã xe!" · "{nickname} đang được cứu hộ".
- **Dữ liệu hiện ra:** tên bạn. Không có vị trí, không có mức nặng nhẹ.
- **Người chơi làm được:** không gì cả, không bấm để xem bản đồ được.
- **Trạng thái (2):** (1) ngã xe; (2) cứu hộ. Mỗi bạn một dòng, dòng mới của cùng một bạn thay dòng cũ, cùng lúc tối đa 2 dòng.
- **Ưu tiên:** tên ai và chuyện gì, đọc được trong 1 giây.
- **Ràng buộc khi vẽ:** cùng cột với báo tụt lại và dòng báo quán phía trước. Trường hợp xấu nhất cột có 5 dòng: 2 dòng tụt lại, 2 dòng bạn gặp chuyện, 1 dòng quán. Nơi mini game hai người rủ nhau có báo riêng, thuộc phần khác.
- **Chỗ dở hiện nay:** trông giống hệt báo tụt lại, dễ bỏ qua.

### 11.3 Bạn trên bản đồ, và bảng tên trên đầu bạn (`MiniMap`, `BigMap`, `RemoteRiders`)

- **Khi nào hiện / đóng:** chấm trên bản đồ nhỏ: luôn có. Danh sách bạn: chỉ trong bản đồ lớn, phím N mở, N hoặc Esc hoặc nút ✕ đóng. Xe 3D của bạn: khi trong vòng 1,5 km, tối đa 9 xe. Bảng tên: chỉ khi bạn cách máy quay dưới 200 m.
- **Chữ thật:** bản đồ lớn: "Bản đồ" · "Bạn cùng nhóm" · "Vị trí của bạn" · "Chưa có bạn cùng nhóm" · "Đang tải bản đồ…" · "Không tải được bản đồ" · chú giải "Nơi làm nhiệm vụ", "Có người nhờ việc". Dòng thứ hai trên bảng tên là việc bạn đang làm: "Ngã xe", "Đang được cứu hộ", "Đang ăn", "Đang sửa xe", "Đang ngủ", "Đang sơ cứu", "Đang chụp ảnh", "Đang bận", "Đang đổ xăng", "Đang nghỉ chân", "Đang đi bộ", "Đang chờ xe ôm", "Đang đi xe ôm", "Đã về đích".
- **Dữ liệu hiện ra:** danh sách: ● màu áo · tên · km, dạng ● Lan · 42.3 km (ví dụ; km trên đoạn đang đứng, dấu chấm). Chấm trên bản đồ có cùng màu áo.
- **Người chơi làm được:** bấm tên trong danh sách: bản đồ bay tới chỗ bạn. Không dịch chuyển tới bạn được. Mở bản đồ lớn thì CHỈ mình dừng, đoàn vẫn đi.
- **Trạng thái (6):** (1) chưa có bạn; (2) có 1 đến 9 bạn; (3) bản đồ đang tải; (4) bản đồ hỏng sau 20 giây; (5) bạn ở gần: có bảng tên; (6) bạn đang làm việc khác: thêm dòng thứ hai trên bảng tên.
- **Ưu tiên:** bạn ở phía trước hay phía sau, cách bao xa. Hiện nay KHÔNG chỗ nào cho xem khoảng cách tới từng bạn, chỉ có km tuyệt đối.
- **Ràng buộc khi vẽ:** 14 loại việc, câu dài nhất 16 ký tự ("Đang được cứu hộ"; EN 28: Waiting for a motorbike taxi). Tên quá dài trên bảng 3D bị thu nhỏ rồi cắt "…". Người đang ngồi sau xe người khác thì BIẾN MẤT khỏi danh sách và bản đồ. Bạn còn đang chuẩn bị thì hiện là "Đang bận". Cột danh sách trong bản đồ lớn rộng 190 px. Bản đồ lớn chiếm 84% màn (điện thoại: toàn màn).
- **Chỗ dở hiện nay:** muốn biết bạn ở đâu phải dừng xe mở bản đồ; km tuyệt đối khó hiểu; dòng việc đang làm trên bảng 3D quá nhỏ để đọc.

### 11.4 Chat trong lúc đi (`ChatPanel`, `hud`)

- **Khi nào hiện / đóng:** Enter hoặc nút ghim 💬 mở; Esc hoặc "Đóng chat" đóng. Không mở được bằng Enter khi đang chuẩn bị, trong điểm dừng, thẻ sự kiện, balo, chụp ảnh, đã kết chuyến, hoặc có hộp thoại nào đang mở. Đã mở sẵn thì không tự đóng. Mất hẳn khi kết chuyến.
- **Chữ thật:** như mục 9.4, thêm "Đóng chat" và [ẩn] "Mở chat nhóm", "Mở chat nhóm, {count} tin chưa đọc". Tin mới khi chat đang đóng: viên nhỏ dạng {tên}: {nội dung}.
- **Dữ liệu hiện ra:** toàn bộ tin từ phòng chờ còn nguyên, tối đa 50 tin; số tin chưa đọc trên nút ghim.
- **Người chơi làm được:** như mục 9.4. Đang gõ thì phím lái không ăn, xe trôi tiếp: chat KHÔNG dừng game.
- **Trạng thái (5):** (1) đóng, không có tin mới; (2) đóng, có số chưa đọc; (3) đóng, viên tin mới nhất hiện 4 giây (chỉ 1 viên, tin sau thay tin trước); (4) mở; (5) lỗi gửi hoặc gửi quá nhanh.
- **Ưu tiên:** khi đang lái: tin mới nhất và ai gửi. Khung chat đầy đủ là phụ.
- **Ràng buộc khi vẽ:** chỗ đứng hiện nay (rộng 340 px): màn cao trên 900 px thì ở trái, cách mép 24, giữa bản đồ nhỏ và đồng hồ tốc độ; màn cao 701 đến 900 (gồm 1280×720) thì cách mép trái 240, từ 210 tới cách đáy 80; màn thấp hơn thì cách mép trái 260; điện thoại thì gần hết bề ngang, từ 180 tới cách đáy 280. Mở chat đè lên cảnh đang lái.
- **Chỗ dở hiện nay:** che bản đồ nhỏ hoặc nút "Nhấn E" tuỳ cỡ màn; ở điện thoại che cả đồng hồ tốc độ; không gửi nhanh emoji được khi chat đang đóng.

### 11.5 Chụp chung cả đoàn (`GroupPhotoHud`)

- **Khi nào hiện / đóng:** nút mở chỉ có ở CHỦ PHÒNG, luôn nằm trên màn lái, ẩn khi đang chuẩn bị, trong điểm dừng, sự kiện, balo, kết chuyến. Khách chỉ thấy khi chủ phòng đã mở. Tự huỷ sau 60 giây. Không có phím.
- **Chữ thật:** chủ phòng: "📸 Chụp chung" → "📸 Chụp ({count} sẵn sàng)" · "Huỷ" · khách: "Tạo dáng rồi bấm Sẵn sàng" · "Sẵn sàng" / "Bỏ sẵn sàng" · trong bảng chọn dáng khi đã sẵn sàng: "Bỏ sẵn sàng để đổi dáng" · đếm ngược 3, 2, 1 với "Tạo dáng nào!" · báo: "Đoàn đang chụp chung ở km {km}, bạn ở xa quá" · "Đoàn đang chụp chung, xong việc rồi chụp sau nhé" · [ẩn] "Chờ chút rồi chụp tiếp".
- **Dữ liệu hiện ra:** số người sẵn sàng dạng 2/3, KHÔNG tính chủ phòng.
- **Người chơi làm được:** chủ phòng mở (mọi người ở gần tự vào chế độ chụp ảnh, xe dừng), chụp bất cứ lúc nào kể cả khi chưa ai sẵn sàng, hoặc huỷ. Khách chọn dáng, bấm sẵn sàng. Chụp xong phải chờ 10 giây.
- **Trạng thái (8):** (1) chờ, chỉ chủ phòng thấy nút; (2) đang tạo dáng, phía chủ phòng; (3) đang tạo dáng, phía khách; (4) khách đã sẵn sàng: khoá đổi dáng; (5) đếm ngược: số rất to giữa màn, mọi nút khoá; (6) vừa chụp, nút mờ 10 giây; (7) khách ở xa quá 60 m: báo 4 giây; (8) khách đang bận: báo 4 giây.
- **Ưu tiên:** với khách: mình phải làm gì (tạo dáng, bấm sẵn sàng). Với chủ phòng: mấy người đã sẵn sàng.
- **Ràng buộc khi vẽ:** đứng chung với bảng chọn dáng, khung ảnh của chế độ chụp ảnh (thuộc phần khác). Câu báo dài nhất 48 ký tự (EN 72). Chỗ đứng của nút: bên phải, cách mép trên 340 px khi nút nhạc đang ghim (mặc định), 238 px khi không; trong chế độ chụp ảnh thì 110 px; có bảng hai người một xe thì dời xuống cách đáy 72 px để khỏi đè.
- **Chỗ dở hiện nay:** nút chụp chung lơ lửng dưới hàng nút ghim như một mảnh rời; ở điện thoại đè lên nút "Nhấn E".

---

## 12. Hai người một xe

Luật: người lái lái và trả tiền xăng, tiền sửa xe. Người ngồi sau không lái, không tự lái, không đổ xăng, không sửa xe, không gọi cứu xăng, không đi nhanh; thể lực hao chỉ × 0,4; vẫn ăn uống, ngủ, sơ cứu bằng tiền của mình. Đi hai người thì xe tăng tốc yếu hơn (× 0,85) và ì dốc hơn (× 1,3) [chỉ có trong code].

Toàn bộ bảng này BIẾN MẤT khi: mở balo, có thẻ sự kiện, chụp ảnh, chơi mini game, ngã xe, được cứu hộ, xem cảnh ngắn, đang ở thẻ "Tới Mèo Vạc rồi!", hoặc đã kết chuyến. Lời mời tới đúng lúc đó có thể hết 30 giây mà mình không hề thấy. Khi mở điểm dừng, bản đồ lớn, menu hành trình hay sổ nhiệm vụ thì bảng VẪN CÒN, nằm mờ dưới lớp phủ và không bấm được.

### 12.1 Bảng của người ngồi sau (`TandemHud`, `passenger`)

- **Khi nào hiện / đóng:** suốt thời gian ngồi sau. Không thu gọn được, không có phím.
- **Chữ thật:** "Ngồi sau {name}" · "Chỉ đường" với ← ↑ → ([ẩn] "Rẽ trái", "Đi thẳng", "Rẽ phải") · "Biểu cảm" với 👋 🙌 💛 😄 ([ẩn] "Vẫy chào", "Cổ vũ", "Thả tim", "Cười vui") · "Đổi lái" · "Xuống xe" · lý do nút mờ: "Dừng xe để đổi lái hoặc xuống xe" · "Chờ hoạt động hiện tại kết thúc" · "Bạn đồng hành đang mất kết nối".
- **Dữ liệu hiện ra:** tên người lái. Đồng hồ tốc độ, xăng trên màn vẫn là của chiếc xe chung. Tên thay thế khi không rõ ai: "bạn đồng hành".
- **Người chơi làm được:** gửi mũi tên (hiện to 3 giây trên màn người lái) · gửi biểu cảm · xin đổi lái · xuống xe. Gửi bao nhiêu lần cũng được, miễn phí, KHÔNG có gì xác nhận là bạn đã thấy.
- **Trạng thái (5):** (1) xe đang chạy: "Đổi lái" và "Xuống xe" mờ, có dòng "Dừng xe để đổi lái hoặc xuống xe"; (2) xe dừng: bấm được; (3) mình đang bận (mở điểm dừng, bản đồ, menu, sổ nhiệm vụ): hai nút mờ với "Chờ hoạt động hiện tại kết thúc", chỉ thấy lờ mờ sau lớp phủ; (4) bạn mất kết nối: "Đổi lái" mờ với "Bạn đồng hành đang mất kết nối"; người lái im lặng quá 10 giây thì mình TỰ THÀNH người lái, không có chữ nào báo; (5) đang có lời mời chờ trả lời: "Đổi lái" mờ.
- **Ưu tiên:** ba mũi tên chỉ đường và biểu cảm, vì đó là toàn bộ việc của người ngồi sau.
- **Ràng buộc khi vẽ:** người ngồi sau KHÔNG có dòng nhắc phím dưới chân màn, không có nút Tự lái. Bảng đang nằm bên phải, cách mép 20, từ 260 xuống, rộng 270, cao tối đa bằng màn trừ 420 px nên ở màn 720 chỉ còn 300 px.
- **Chỗ dở hiện nay:** nhìn như một tờ khai, không vui; các nút chỉ có hình không có chữ; dòng lý do nút mờ dễ hiểu nhầm là lời nhắc.

### 12.2 Phía người lái: mũi tên, biểu cảm, và bảng nhỏ (`TandemHud`, `driver`)

- **Khi nào hiện / đóng:** bảng nhỏ hiện suốt khi chở bạn. Mũi tên và biểu cảm hiện 3 giây rồi mất.
- **Chữ thật:** "Mệt rồi, dừng xe để đổi lái nhé" · "Đổi lái" · "Xuống xe" · các lý do như 12.1.
- **Dữ liệu hiện ra:** mũi tên to 64 px giữa trên cùng; biểu cảm 32 px ngay dưới, chỉ giữ cái mới nhất.
- **Người chơi làm được:** xin đổi lái, xuống xe. Không gửi lại mũi tên hay biểu cảm được.
- **Trạng thái (5):** (1) bình thường; (2) mệt (thể lực dưới 30): thêm câu nhắc; (3) đang có mũi tên; (4) đang có biểu cảm; (5) hai nút mờ vì xe đang chạy, mình đang bận, hoặc bạn mất kết nối: cùng ba câu lý do như 12.1.
- **Ưu tiên:** mũi tên, phải thấy ngay mà không rời mắt khỏi đường.
- **Ràng buộc khi vẽ:** mũi tên chiếm khoảng từ 24 tới 126 px tính từ mép trên, giữa màn, ĐÈ lên cột báo (bắt đầu ở 88 px). Nếu người lái đổi lái xong thì hai bảng hoán đổi cho nhau.
- **Chỗ dở hiện nay:** không có tên người gửi; đè lên dòng báo tụt lại.

### 12.3 Lời mời và lời đáp (`TandemHud`, `tandem-request`)

- **Khi nào hiện / đóng:** lời mời sống 30 giây. Trong chuyến chỉ có hai loại: xin đổi lái (giữa hai người trong cặp) và mời lên xe (tới người đang đi bộ).
- **Chữ thật:** bên nhận: "{name} muốn đổi lái" · "{name} mời bạn lên xe" · "Đồng ý" · "Từ chối" · (câu "{name} mời bạn đi đôi" có trong code nhưng trong chuyến không xảy ra) · bên gửi: "Đang chờ {name} trả lời…" · "Lời yêu cầu đã bị từ chối hoặc hết hạn".
- **Dữ liệu hiện ra:** tên người mời. KHÔNG có đếm ngược thời gian còn lại.
- **Người chơi làm được:** đồng ý, từ chối. Người gửi không rút lại được.
- **Trạng thái (4):** (1) nhận xin đổi lái: "Đồng ý" mờ nếu xe đang chạy; (2) nhận lời mời lên xe; (3) đang chờ bên kia; (4) bị từ chối hoặc hết giờ: báo 3,5 giây, chỉ người gửi thấy.
- **Ưu tiên:** lời mời đang nhận, có hạn giờ.
- **Ràng buộc khi vẽ:** mỗi người một lời mời đang chờ. Nằm trong bảng ở mép phải. Không có tiếng nào báo khi lời mời tới.
- **Chỗ dở hiện nay:** nằm lẫn trong bảng, dễ lỡ; không thấy giờ còn lại; xe phải dừng mới đồng ý được mà người nhận không được báo trước.

### 12.4 Hỏi trước khi xuống xe (`TandemHud`, `confirm`)

- **Khi nào hiện / đóng:** bấm "Xuống xe" (chỉ bấm được khi xe dừng). Esc hoặc "Huỷ" để thôi.
- **Chữ thật:** "Xuống xe" · "Bạn sẽ ở lại đây, xe đi tiếp với bạn đồng hành. Bạn phải đi bộ hoặc gọi xe ôm." · "Huỷ" · "Xác nhận xuống xe".
- **Dữ liệu hiện ra:** không có số nào: không nói đi bộ bao xa, xe ôm bao nhiêu tiền.
- **Người chơi làm được:** huỷ (chọn sẵn) hoặc xác nhận.
- **Trạng thái (2):** (1) đang hỏi; (2) xe chạy lại trong lúc hỏi: nút xác nhận mờ.
- **Ưu tiên:** hậu quả: mất xe, phải đi bộ.
- **Ràng buộc khi vẽ:** hộp hỏi này KHÔNG dừng game. Câu dài 78 ký tự (EN 106). Người lái xuống xe thì người ngồi sau thành người lái và giữ xe.
- **Chỗ dở hiện nay:** quyết định đắt nhất của phần đi đôi mà không kèm giá xe ôm hay khoảng cách tới điểm thuê xe gần nhất.

### 12.5 Khoảnh khắc đổi lái (`tandem-swap-animation`)

- **Khi nào hiện / đóng:** ngay sau khi hai bên đồng ý, 3 giây, cả hai người thấy. Trên cảnh 3D hai nhân vật đổi chỗ.
- **Chữ thật:** "Đổi lái".
- **Dữ liệu hiện ra:** không có. Không nói giờ ai lái.
- **Người chơi làm được:** không gì cả, lái được ngay.
- **Trạng thái (1):** (1) đang hiện.
- **Ưu tiên:** mình giờ là người lái hay người ngồi sau.
- **Ràng buộc khi vẽ:** nằm giữa đáy, cách đáy 100 px, một mình ở đó, không trùng thứ gì ở màn máy tính.
- **Chỗ dở hiện nay:** trông y hệt một cái nút bấm được, và không nói rõ vai mới.

---

## 13. Đi bộ, xe ôm, thuê xe

Chỉ xảy ra trong nhóm, sau khi xuống khỏi xe chung.

### 13.1 Đi bộ và gọi xe ôm (`TandemHud`, `stranded`)

- **Khi nào hiện / đóng:** từ lúc xuống xe tới khi được đón hoặc thuê xe mới. Ẩn hiện theo cùng luật với bảng hai người một xe (đầu mục 12).
- **Chữ thật:** "Bạn đang đi bộ" · "Gọi xe ôm" · "Giá {fare} · Chờ {minutes} phút" · "Không đủ tiền." · "Không gọi được" · "Xe ôm đang tới…" · "Tua nhanh" · "Đang đi xe ôm tới điểm thuê xe" · "Tua nhanh ×4".
- **Dữ liệu hiện ra:** giá và số phút, CHỈ hiện SAU khi đã gọi và đã trừ tiền. Ví dụ thật trên ảnh chụp: Giá 30.000 đ · Chờ 17 phút. Giá = 8.000 đ mỗi km tới điểm thuê xe gần nhất, làm tròn lên hàng nghìn, tối thiểu 30.000 đ [chỉ có trong code]. Chờ 10 đến 20 phút giờ game. (tính ra) giữa đường Hà Giang và Yên Minh khoảng 389.000 đ, giữa vòng Du Già khoảng 552.000 đ.
- **Người chơi làm được:** đi bộ bằng phím lái (rất chậm, thể lực hao gấp đôi, hết thể lực là đứng yên) · gọi xe ôm (trừ tiền ngay, không huỷ được) · "Tua nhanh" để khỏi chờ (đồng hồ game nhảy, vẫn đói khát) · "Tua nhanh ×4" bật tắt khi đang ngồi xe ôm.
- **Trạng thái (6):** (1) đi bộ; (2) đang chờ xe ôm; (3) xe tới nơi, đang chở: có nút tua ×4, bật hoặc tắt; (4) tới nơi: xe ôm dừng, hiện bảng thuê xe (13.3); (5) không đủ tiền; (6) không gọi được.
- **Ưu tiên:** mình đang không có xe, và cách thoát ra nhanh nhất. Giá xe ôm phải thấy TRƯỚC khi bấm.
- **Ràng buộc khi vẽ:** trong lúc này không có tốc độ xe, còi và vẫy tay bị mờ. Vẫn thấy bản đồ và chỉ số. Phím E vẫn ghé được quán.
- **Chỗ dở hiện nay:** gọi xong mới biết mất bao nhiêu tiền; không có đồng hồ chờ còn bao lâu; ba trạng thái khác nhau mà bảng gần như không đổi.

### 13.2 Đón bạn đang đi bộ (`TandemHud`, `offers`)

- **Khi nào hiện / đóng:** hiện khi mình có xe, còn trống chỗ, đứng yên trong vòng 10 m với bạn đang đi bộ. Đi khỏi là mất.
- **Chữ thật:** "Đón {name}".
- **Dữ liệu hiện ra:** tên bạn. Bạn đang ngồi xe ôm thì không hiện.
- **Người chơi làm được:** bấm để mời lên xe; bạn kia phải bấm "Đồng ý" (30 giây).
- **Trạng thái (2):** (1) có người đón được, mỗi người một nút; (2) đang chờ trả lời: nút mất, thay bằng "Đang chờ {name} trả lời…".
- **Ưu tiên:** xuất hiện là phải thấy ngay, vì hai xe chỉ đứng cạnh nhau một lúc.
- **Ràng buộc khi vẽ:** có thể nhiều người cùng đi bộ một chỗ, mỗi người một nút.
- **Chỗ dở hiện nay:** một nút trơ trọi trong bảng rỗng ở mép phải.

### 13.3 Điểm thuê xe (`RentalPanel`)

- **Khi nào hiện / đóng:** khi mình đang đi bộ, hoặc xe ôm đã dừng, trong vòng 80 m quanh một trong 4 điểm: TP Hà Giang, Yên Minh, Phố cổ Đồng Văn, Mèo Vạc. Đi khỏi là mất. Khác với bảng đi bộ, bảng này mất ở MỌI lúc game dừng, kể cả khi mở bản đồ hay menu. Không có nút đóng.
- **Chữ thật:** "Điểm thuê xe {name}" · mỗi xe: tên xe, "Tốc độ tối đa: {speed} km/h", "Giá thuê đầy đủ: {price} — bạn tự trả, không chia", nút "Thuê xe này" · "Về bằng xe khách" · lỗi "Không đủ tiền." · "Chưa thể thực hiện tại đây."
- **Dữ liệu hiện ra:** đủ ba xe với giá và tốc độ như bảng ở mục 5.1. Xe mới: đầy bình 4 L, các bộ phận 70 đến 100%.
- **Người chơi làm được:** thuê một xe (trả đủ giá, từ đó đi một mình) hoặc về bằng xe khách (13.4). Không có bảo dưỡng ở đây.
- **Trạng thái (3):** (1) chọn xe; (2) không đủ tiền; (3) không làm được tại đây.
- **Ưu tiên:** giá, và mình còn bao nhiêu tiền.
- **Ràng buộc khi vẽ:** tiêu đề dài nhất (Điểm thuê xe Phố cổ Đồng Văn) 28 ký tự. Bảng này KHÔNG dừng game, và hiện CÙNG LÚC với bảng đi bộ ở mép phải. Đang nằm bên trái, cách mép 20, từ 160 xuống, rộng 330.
- **Chỗ dở hiện nay:** che bản đồ nhỏ và đồng hồ tốc độ; không có hình xe, không so sánh được.

### 13.4 Hỏi trước khi về bằng xe khách (`RentalPanel`, `confirm`)

- **Khi nào hiện / đóng:** bấm "Về bằng xe khách". Esc hoặc "Huỷ" để thôi.
- **Chữ thật:** "Về bằng xe khách" · "Về bằng xe khách sẽ kết thúc chuyến đi của riêng bạn. Bạn có muốn về không?" · "Huỷ" · nút xác nhận cũng ghi "Về bằng xe khách".
- **Dữ liệu hiện ra:** không có. Xe khách miễn phí [chỉ có trong code].
- **Người chơi làm được:** huỷ (chọn sẵn) hoặc về: chuyến của MÌNH kết thúc, hiện tổng kết "Chuyến đi đã kết thúc!", đoàn đi tiếp.
- **Trạng thái (1):** (1) đang hỏi.
- **Ưu tiên:** chuyến đi sẽ kết thúc.
- **Ràng buộc khi vẽ:** không dừng game. Câu dài 75 ký tự.
- **Chỗ dở hiện nay:** không nói là miễn phí, không nói bạn bè vẫn đi tiếp được.

---

## 14. Kết chuyến

### 14.1 Tới Mèo Vạc: về hay đi tiếp (`BusChoice`)

- **Khi nào hiện / đóng:** khi xe chạy hết đường chính tới ngã ba vào Mèo Vạc. Đóng khi chọn. Chọn đi tiếp rồi thì không hỏi lại, trừ khi quay đầu ra xa hơn 200 m rồi tới lại. Trong nhóm: mỗi người một thẻ riêng, KỂ CẢ hai người trên cùng một xe, mỗi người tự chọn (suy ra từ code).
- **Chữ thật:** 🚌 "Tới Mèo Vạc rồi!" · "Nghỉ chân tại Mèo Vạc: về bằng xe khách hoặc đi tiếp vòng Du Già khoảng {km} km." · "Về bằng xe khách (kết thúc chuyến)" · "Đi tiếp vòng Du Già về Hà Giang (~{km} km)" · "Phím 1 / 2 để chọn · Tab để chuyển · Enter xác nhận · Esc để chờ thêm".
- **Dữ liệu hiện ra:** km = 137. KHÔNG có: đã đi bao xa, còn bao nhiêu xăng, tiền, thể lực, mấy giờ.
- **Người chơi làm được:** 1: về, kết thúc chuyến ngay, miễn phí. 2: đi tiếp, được khoảng 137 km nữa (vòng Du Già không có điểm thuê xe nào).
- **Trạng thái (1):** (1) đang hỏi. Game dừng, mọi phím lái bị khoá, nút 1 được chọn sẵn.
- **Ưu tiên:** đây là một MỐC lớn: đã đi hết cung chính. Hai lựa chọn cách nhau rất xa về hậu quả.
- **Ràng buộc khi vẽ:** đoạn giới thiệu dài 79 ký tự, dòng nhắc phím 69 ký tự (EN 76). Nút dài nhất 41 ký tự. Ở điện thoại dòng nhắc phím không có nghĩa.
- **Chỗ dở hiện nay:** "Esc để chờ thêm" KHÔNG làm gì cả; hai nút trông như nhau dù một nút kết thúc trò chơi; nút kết thúc lại đứng trước và được chọn sẵn.

### 14.2 Tổng kết chuyến đi (`TripSummary`)

- **Khi nào hiện / đóng:** khi chuyến kết thúc: về bằng xe khách từ Mèo Vạc, đi hết vòng về TP Hà Giang, về bằng xe khách khi đang đi bộ, hoặc rơi vực lần hai khi đang bị thương nặng (chỉ độ khó "Thật"; hiện sau khi màn cứu hộ xong). Chỉ đóng bằng "Đi chuyến mới". Esc không làm gì.
- **Chữ thật:** ✿ · "Cung đường QL4C" · một trong bốn tiêu đề: "Về tới Mèo Vạc rồi!" · "Về tới TP Hà Giang rồi — trọn vòng Hà Giang!" · "Chuyến đi đã kết thúc!" · "Chuyến đi dừng lại" · dòng dưới: "Đường xa đã ở phía sau. Giữ lại chút nắng và những khoảnh khắc dễ thương nhé." hoặc khi rơi vực: "Bạn bị thương nặng sau lần rơi vực thứ hai." · nhãn số: "Quãng đường", "Thời gian trong game", "Thời gian chơi thật", "Lần hỏng xe", "Tiền còn lại" · dạng giờ "{n} ngày", "{h} giờ {m} phút", "{n} phút" · 🏸 "Danh hiệu:" với "Cao thủ đánh yến" · "Những tấm ảnh mang về" · "Ảnh mới nhất trước · Chạm ảnh để xem lớn" · "Xem lớn" / "Thu nhỏ" · [ẩn] "Kỷ niệm tại km {km}" · ☀ "Chưa có ảnh cũng không sao. Chuyến sau, dừng lại một chút để giữ một góc trời nhé." · nút "Đi chuyến mới".
- **Dữ liệu hiện ra:** 5 số, ví dụ thật trên ảnh chụp: 0,1 km · 0 giờ 0 phút · 0 phút · 0 · 1.700.000 đ. Thời gian trong game có thể rất dài, ví dụ 2 ngày 14 giờ 25 phút. Ảnh: chỉ ảnh của chuyến này, mới nhất trước, kèm số lượng.
- **Người chơi làm được:** chạm ảnh để phóng to hoặc thu nhỏ · "Đi chuyến mới": xoá bản lưu chuyến này, tải lại trang, về màn chuẩn bị. KHÔNG có: xem hộ chiếu, tải ảnh, chia sẻ, đi tiếp, xem bạn bè.
- **Trạng thái (7):** (1) về từ Mèo Vạc; (2) trọn vòng; (3) đang đi bộ mà về bằng xe khách; (4) dừng vì rơi vực: tiêu đề và câu khác, nhưng phần còn lại vẫn vui y như cũ; (5) không có ảnh; (6) có ảnh, có thể tới 60 ảnh (giới hạn cả album); (7) có danh hiệu (hiện chỉ có một danh hiệu trong game).
- **Ưu tiên:** cảm giác đã đi xong và những gì mang về. Năm con số là phụ.
- **Ràng buộc khi vẽ:** tiêu đề dài nhất 44 ký tự. Phải chịu được 0 ảnh và 60 ảnh. Màn này che hết: chat, chụp chung, bảng hai người một xe đều mất; bạn trong đoàn thấy mình là "Đã về đích". Nền sau là cảnh 3D làm mờ. Dòng "© OpenStreetMap contributors" vẫn phải ở góc.
- **Chỗ dở hiện nay:** năm ô số khô khan, không bản đồ, không nơi đã qua, không dấu hộ chiếu vừa có, không kỷ vật, không nhắc tới bạn đồng hành; nhãn luôn là "Cung đường QL4C" kể cả khi đi vòng Du Già; kết thúc buồn và vui trông như nhau.

### 14.3 Không lưu được tiến độ (`hud-save-failed`)

- **Khi nào hiện / đóng:** khi trình duyệt không ghi được bản lưu. Hiện từ lúc hỏng tới lần lưu sau thành công. Game tự lưu mỗi 30 giây và ở các mốc quan trọng.
- **Chữ thật:** "Chưa lưu được tiến độ".
- **Dữ liệu hiện ra:** không có lý do, không có việc cần làm.
- **Người chơi làm được:** không gì cả.
- **Trạng thái (1):** (1) đang hỏng.
- **Ưu tiên:** phải thấy được, vì người chơi có thể mất cả chuyến.
- **Ràng buộc khi vẽ:** đang nằm giữa đáy, cách đáy 44 px, sát ngay trên hàng nhắc phím. Không hiện ở màn tổng kết.
- **Chỗ dở hiện nay:** một dòng chữ nhỏ, không nói cách cứu.

---

## 15. Cái gì hiện cùng lúc, và nằm ở đâu

Vị trí đo ở màn 1280×720, tính từ mép.

| Chỗ | Đang có gì | Va vào nhau khi |
|---|---|---|
| Trên cùng, giữa, từ 24 | mũi tên chỉ đường, biểu cảm của người ngồi sau (3 giây) | đè lên cột báo ngay dưới |
| Giữa, từ 88 | cột báo: tụt lại (2 dòng) · bạn ngã xe (2 dòng) · quán phía trước (1 dòng) | rộng tối đa bằng màn trừ 500 px |
| Phải, từ 340 khi nút nhạc đang được ghim (mặc định có ghim); từ 238 khi không ghim nhạc | nút "📸 Chụp chung" (chỉ chủ phòng) | có bảng hai người một xe thì dời xuống cách đáy 72 |
| Phải, từ 260, rộng 270 | bảng hai người một xe (kể cả lúc đi bộ) | |
| Trái, từ 160, rộng 330 | bảng thuê xe | che bản đồ nhỏ và đồng hồ tốc độ |
| Trái 240, từ 210 tới cách đáy 80, rộng 340 | khung chat đang mở | che bảng thuê xe, nút "Nhấn E" |
| Giữa đáy, cách đáy 100 | viên "Đổi lái" (3 giây) | không va gì |
| Giữa đáy, cách đáy 44 | "Chưa lưu được tiến độ" | sát ngay trên hàng nhắc phím |
| Giữa màn, 48% từ trên | "Đang tải...", và thêm "Đang tải địa hình…" ở đúng tâm | đè nhau |
| Giữa màn | đếm ngược chụp chung, dòng báo chụp chung (28% từ trên) | |

Ở điện thoại (dưới 600 px): cột báo xuống 220 px; nút chụp chung vẫn ở 340 px khi có ghim nhạc, 226 px khi không; khung chat gần hết bề ngang từ 180 px. Các bảng hai người một xe và thuê xe vẫn giữ nguyên chỗ, nên chồng lên nhau.

**Cùng lúc trên một màn, trường hợp xấu nhất có thật:** người ngồi sau trong một đoàn 10 người: bảng hai người một xe, cột báo 5 dòng, khung chat, bản đồ nhỏ, đồng hồ, 4 vòng chỉ số, hàng nút ghim.

---

## 16. Có trong code nhưng hôm nay chưa cho người chơi thấy

Đây là chất liệu có sẵn, không cần làm thêm luật mới:

- Độ khó ảnh hưởng những gì (bảng 4.1), đặc biệt: "Thư giãn" không bao giờ hỏng xe, "Thật" không có tự lái và không đi nhanh.
- Mỗi món đồ dùng để làm gì, và mang tối đa mấy (bảng 6.2).
- Xe hơn kém nhau về leo dốc, hao xăng, độ bền (bảng 5.1).
- Tiền còn lại ở bước 2 và bước 3 (game tính được ngay lúc chọn).
- Bản lưu chuyến dở còn biết: xe, mùa, tiền, xăng, đồ, việc đang nhận.
- Tổng kết còn biết: độ khó, mùa, xe, bạn cùng đoàn, việc đã làm, dấu đã có. Số lần ngã xe thì KHÔNG được ghi lại.
- Khoảng cách trên đường từ mỗi người tới người đi đầu (game đang dùng để tính "tụt lại").
- Giá xe ôm và quãng đường tới điểm thuê xe, tính được trước khi gọi.
- Mỗi ảnh có lưu km, giờ trong game và điểm dừng gần đó; màn tổng kết không ghi ra, chỉ có tấm ảnh.

---

## 17. Chưa rõ

- **Cặp đôi khi một người đã kết thúc chuyến:** không có luật nào gỡ cặp lúc đó (`../../../packages/shared/src/tandem/protocol.ts:291` chỉ cho gỡ ở phòng chờ). Suy ra từ code: người ngồi sau chọn đi tiếp trong khi người lái đã về thì xe đứng yên; xin đổi lái không ai trả lời được vì màn bên kia là tổng kết; lối ra là "Xuống xe", hoặc chờ người kia đóng trang quá 10 giây thì mình thành người lái. KHÔNG có chữ nào giải thích cho người chơi. Chưa ai chạy thử.
- **Người ngồi sau vào chuyến trước người lái:** người lái còn ở màn chuẩn bị thì người ngồi sau thấy gì, chưa rõ (`prep/PrepScreen.tsx:136-150`, `net/tandem-runtime.ts`).
- **Bạn cùng cặp rời phòng lúc đang chuẩn bị:** sau 10 giây người ngồi sau thành người lái, nhưng tiền thuê xe có còn bị chia đôi không, chưa rõ (`prep/PrepScreen.tsx:187-190` vẫn tính theo vai trong cặp).
- **Người ngồi sau lên đường trước, rồi người lái mới đổi xe:** phần tiền người ngồi sau đã trả có đổi theo không, chưa rõ (`prep/PrepScreen.tsx:192-215`).
- **Hai câu "đang tải" đè nhau giữa đường:** đọc CSS thì thấy trùng chỗ (`world/World.tsx:1645`, `hud/hud.css:390`), chưa có ảnh chụp nào bắt được lúc đó.
- **Ảnh chụp hộ chiếu cũ** (`p8-*`) còn ghi "Bạn đồng hành" ở tiêu đề khối tài khoản; code hiện nay là "Tài khoản". Theo code.
