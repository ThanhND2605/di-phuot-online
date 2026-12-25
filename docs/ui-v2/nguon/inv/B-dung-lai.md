# B. Dừng lại: mọi màn hiện ra khi xe dừng

Bản kê để vẽ lại giao diện mà không cần đọc code. Chữ trong dấu `…` là chữ thật trong game, chép nguyên văn. Chữ trong ngoặc nhọn như {tên}, {km}, {tiền} là chỗ game điền vào. "Chưa rõ" kèm tên file và số dòng là chỗ chỉ suy ra từ code, chưa chơi thử.

Bản kê này gồm 21 màn hoặc khối (mục 1 đến 21), rồi 6 bảng tra (loại nơi dừng, món ăn, sự kiện, nhiệm vụ, câu báo, độ dài chữ), cuối cùng là các điều bất ngờ.

---

## 0. Luật chung (đọc trước, các mục sau không nhắc lại)

### 0.1 Đường đi của một lần dừng

1. Đang chạy, còn tối đa 300 m tới quán phía trước: dải nhỏ trên đầu màn, ví dụ `🍜 Com Gia Dinh · 173 m phía trước — chạy chậm để ghé`. Dải này chỉ báo quán, homestay, cây xăng, tiệm sửa xe. Không báo 11 điểm dừng chính.
2. Chạy chậm dưới 15 km/h và ở trong tầm (quán các loại: 120 m trước hoặc sau; điểm dừng chính: 200 m trước hoặc sau): nút `Nhấn E để ghé {tên}` hiện giữa màn.
3. Nhấn E hoặc bấm nút: xe dừng hẳn, nền tối đi, menu mở, đồng hồ game đứng yên.
4. Mua, ngủ, sửa, nghỉ, nhận việc. Bấm bao nhiêu lần cũng được. Kết quả báo bằng một câu ngắn ở đáy màn, 3,5 giây.
5. Esc hoặc `Đóng`: menu tắt. Các đoạn phim ngắn của những việc vừa làm chạy lần lượt (6 đến 7 giây mỗi đoạn, bỏ qua được).
6. Nếu có sự kiện đang chờ thì thẻ sự kiện mở ra. Sau đó chạy tiếp.

Có ba kiểu dừng khác không qua nút E: thẻ sự kiện (mục 17) tự chặn xe lại bất kể đang chạy nhanh hay chậm; hộp chọn xe khách ở Mèo Vạc (mục 20); tự lái (phím L) tự phanh khi tới mỗi điểm dừng chính và báo `Đã tới {stop}. Bấm L để đi tiếp` ở vùng cảnh báo phía trên.

### 0.2 Con số chung

- **Tiền:** luôn viết dạng `25.000 đ` (dấu chấm ngăn nghìn, một dấu cách, chữ đ). Lớn nhất thường gặp: `3.000.000 đ`. Tiền đầu chuyến trước khi mua sắm: Thư giãn 3.000.000 đ, Phượt thủ 2.000.000 đ, Thật 1.500.000 đ. Sau khi thuê Wave 110 (300.000 đ) ở độ khó Phượt thủ còn `1.700.000 đ`.
- **Ba độ khó:** `Thư giãn`, `Phượt thủ`, `Thật`.
- **Giờ:** chuyến bắt đầu 07:00 ngày đầu. Đêm từ 18:30 đến 05:30. 1 giây thật bằng 3 giây trong game khi đang chạy.
- **Bốn chỉ số của người và xe:** `Xăng` (lít, bình 4 L), `Thể lực`, `Độ no`, `Nước` (ba chỉ số sau từ 0 đến 100).
- **Mọi lúc chờ đều là đồng hồ nhảy tới ngay khi bấm** (nghỉ chân, ngủ, đi thuyền, đi nhanh, và mọi số phút "chờ" hay "nghỉ" ở thẻ sự kiện). Người chơi không phải đợi thật, không có màn chờ hay thanh tiến độ. Riêng ngủ và nghỉ chân có đoạn phim ngắn sau khi đóng menu (mục 21).
- **Thời gian trôi thì người đói và khát.** Mỗi giờ game: độ no giảm 8, nước giảm 12, nhân với hệ số độ khó (Thư giãn 0,6; Phượt thủ 1; Thật 1,2). Khi ngủ chỉ hao một nửa.
- **Thể lực khi đứng yên:** nghỉ ngơi +15 mỗi giờ; ngủ +12,5 mỗi giờ; đứng chờ (không nghỉ) giảm khoảng 1 mỗi giờ.
- **Đang bị thương** thì thể lực không vượt quá 70 (`Chấn thương`) hoặc 40 (`Chấn thương nặng`), dù ăn hay ngủ.
- **Sáu mùa** (chọn ở màn chuẩn bị, theo tháng): `Hoa đào, hoa mận` (tháng 1–3), `Mùa nước đổ` (4–6), `Hè lúa xanh` (7–8), `Mùa lúa chín` (9), `Tam giác mạch` (10–11), `Hoa cải vàng` (12). Mùa đổi giá ăn, giá ngủ, sự kiện gặp trên đường và vài trò chơi.
- **Tên nơi không có tên riêng** hiện thành `{loại} · km {x.x}`, ví dụ `Quán ăn · km 44.8`, dấu chấm thập phân. Số km tính từ đầu **con đường đang đi**, không phải từ TP Hà Giang: trên vòng Du Già và đường lên Lũng Cú nó đếm lại từ 0.

### 0.3 Đi một mình, đi nhóm, đi đôi

- **Một mình** và **nhóm (tối đa 10 người, mỗi người một xe):** menu giống nhau. Menu của ai người nấy mở; bạn bè không bị dừng theo. Trong lúc đó bạn bè thấy trạng thái dưới tên: `Đang bận` khi menu hoặc thẻ sự kiện mở, và `Đang ăn`, `Đang ngủ`, `Đang sửa xe`, `Đang đổ xăng`, `Đang nghỉ chân` khi đoạn phim chạy.
- **Đi đôi (hai người một xe), người lái:** đầy đủ như đi một mình, trừ đi nhanh không dùng được (mục 9) và giá chở hàng chỉ còn 1 chỗ, 15 kg (mục 13).
- **Đi đôi, người ngồi sau** và **người đang đi bộ (vừa xuống xe):** không có cây xăng, tiệm sửa xe, gọi tiếp xăng, đi nhanh. Vẫn ăn, ngủ, nghỉ chân, nhận nhiệm vụ, chơi trò nhỏ bằng tiền của mình.

### 0.4 Khung và lớp hiện nay

- Menu và thẻ sự kiện: hộp giữa màn, rộng tối đa 420 px, cao tối đa bằng màn trừ 32 px, dài hơn thì cuộn. Nền sau tối nhẹ (nâu trong suốt).
- Câu báo ngắn: đáy màn, giữa, cách đáy 24 px, rộng tối đa 360 px, nằm trên nền tối nên vẫn thấy khi menu mở.
- Hộp chọn xe khách nằm trên menu. Tấm báo nhiệm vụ (mục 15) nằm trên tất cả.
- Đồng hồ, bản đồ nhỏ, bảng tốc độ, bốn vòng chỉ số vẫn nằm phía sau nền tối khi menu mở.
- Nút hiện nay cao ít nhất 44 px.
- Điện thoại: bố cục đổi khi màn rộng từ 600 px trở xuống. Ảnh chụp thử dùng 390×844 và 360×800.

### 0.5 Phím dùng chung

- `E` mở nơi gần nhất. `Esc` đóng menu. `Tab` và `Shift+Tab` chạy vòng trong hộp. `Enter` hoặc `Space` bấm nút đang chọn.
- Không có phím số trong menu và thẻ sự kiện. Chỉ hộp chọn xe khách có phím `1` và `2`.

### 0.6 Những thứ làm game đứng yên

Menu dừng chân, thẻ sự kiện, hộp chọn xe khách, trò chơi nhỏ, đoạn phim, chế độ chụp ảnh, balo, menu chính, bản đồ lớn, sổ nhiệm vụ, lúc ngã, lúc cứu hộ. Khi đi nhóm chỉ máy của mình đứng, bạn bè vẫn chạy.

---

## Phần 1. Các màn và khối

### 1. Nút mời ghé (`StopMenu`, khối `poi-prompts`)

- **Khi nào hiện / khi nào đóng:** hiện khi không có menu nào mở, tốc độ dưới 15 km/h, và có nơi trong tầm (quán các loại 120 m, điểm dừng chính 200 m, tính dọc đường, cả phía trước lẫn phía sau). Tắt ngay khi chạy từ 15 km/h trở lên, ra khỏi tầm, hoặc mở menu. Phím mở: `E`. Không có phím tắt nút.
- **Chữ thật:** `Nhấn E để ghé {tên}`. Trước câu có thể có dấu `★` (nơi cần tới cho nhiệm vụ đang làm) hoặc `❗` (có người ở đây nhờ việc). Ví dụ: `Nhấn E để ghé Petrolimex Quang Trung`; `❗ Nhấn E để ghé Cổng trời Quản Bạ`; `Nhấn E để ghé Homestay · km 16.2`.
- **Dữ liệu hiện ra:** chỉ có tên nơi. Không có loại nơi, giá, khoảng cách hay việc làm được ở đó. Tên lấy từ bản đồ thật nên lẫn tiếng Việt có dấu, không dấu, tiếng Anh: `2 Cô lùn quán`, `Com Gia Dinh`, `Sua Xe`, `very good pancakes and fried rice`.
- **Việc người chơi làm được:** nhấn `E` hoặc bấm nút để mở menu nơi đó. Miễn phí. Xe dừng hẳn. Khi hai nút cùng hiện (một quán và một điểm dừng), **cả hai đều ghi "Nhấn E" nhưng E luôn mở quán**, muốn mở điểm dừng phải bấm chuột hoặc chạm.
- **Trạng thái (8):** (1) không có gì gần, không hiện; (2) một quán; (3) một điểm dừng; (4) cả hai, hai nút chồng nhau; (5) có dấu ★; (6) có dấu ❗ (nơi vừa là ★ vừa là ❗ thì chỉ hiện ★); (7) người ngồi sau hoặc đang đi bộ: nút cây xăng và tiệm sửa xe không hiện, các nơi khác vẫn hiện; (8) trên điện thoại, lúc tấm báo nhiệm vụ nổi đang mở: nút bị dồn xuống đáy, khối chỉ cao 44 px, chữ 12 px, nút thứ hai bị che.
- **Ưu tiên:** 1. Loại nơi và tên. 2. Dấu nhiệm vụ. 3. Phím E. Có thể ẩn: chữ "Nhấn E" trên điện thoại vì không có bàn phím.
- **Ràng buộc cho người thiết kế:** tối đa 2 nút mời, cộng 1 nút gọi tiếp xăng (mục 2) là 3 nút cùng lúc. Tên dài nhất 50 ký tự: `Cong Ty Co Phan Thao Duoc Cao Nguyen - Kapl herbes` (một quán ngay ở Cổng trời Quản Bạ, nên hay hiện cùng nút điểm dừng). Lúc bắt đầu chuyến người chơi đứng ngay ở TP Hà Giang nên nút có ❗ hiện liền. Có thể cùng hiện với dải "phía trước", cảnh báo hết xăng, câu báo ngắn, tấm báo nhiệm vụ.
- **Chỗ dở hiện nay:** nút nằm giữa màn, che đúng lưng nhân vật. Mọi nơi trông giống nhau, không biết là cây xăng hay quán ăn nếu chỉ đọc tên.

### 2. Nút gọi người tiếp xăng (`StopMenu`)

- **Khi nào hiện / khi nào đóng:** hiện khi xăng về 0, xe là của mình (đi một mình hoặc người lái), không có menu mở. Không cần đứng gần nơi nào. Tắt khi có xăng lại. Không có phím riêng.
- **Chữ thật:** `Gọi người tiếp xăng (200.000 đ)`. Cùng lúc vùng cảnh báo phía trên hiện `Hết xăng rồi! Dắt xe đến điểm tiếp sức nhé.`
- **Dữ liệu hiện ra:** giá cố định 200.000 đ, đổi lấy 1 L xăng (không ghi trên nút).
- **Việc người chơi làm được:** bấm để mua. Trừ 200.000 đ, thêm 1 L, không mất phút nào. Hoặc bỏ qua, dắt xe tối đa 4 km/h tới cây xăng, hoặc dùng `Can xăng 1 L` trong balo (phím B).
- **Trạng thái (5):** (1) đủ tiền; (2) không đủ tiền: nút vẫn bấm được, bấm xong mới báo `Không đủ tiền.`; (3) xong: `Đã tiếp xăng!`; (4) độ khó Thư giãn: không bao giờ hiện vì xăng không tụt dưới 0,4 L; (5) người ngồi sau, người đi bộ: không hiện.
- **Ưu tiên:** 1. Biết là hết xăng. 2. Giá. 3. Sẽ được 1 L.
- **Ràng buộc cho người thiết kế:** nằm chung cột với nút mời ghé, có thể là nút thứ ba. Chỉ gọi được khi đã cạn hẳn, không gọi trước được.
- **Chỗ dở hiện nay:** không nói được bao nhiêu lít. Giá gấp 8 lần cây xăng (25.000 đ một lít) nhưng không có gì cho thấy là đắt. Không hỏi lại trước khi trừ tiền.

### 3. Khung menu dừng chân (`StopMenu`, khối `poi-menu`)

Khung chung cho mục 4 đến 14. Mỗi loại nơi chỉ khác phần nút ở dưới.

- **Khi nào hiện / khi nào đóng:** mở bằng `E` hoặc bấm nút mời ghé. Đóng bằng `Esc` hoặc nút `Đóng`. Đi nhanh thành công cũng tự đóng. Khi đóng: tấm báo nhiệm vụ trong menu mất theo, đoạn phim chờ sẵn chạy, sự kiện đang chờ mở ra, game tự lưu.
- **Chữ thật:** tên nơi ở đầu; nút `Đóng`; `Ví tiền: {tiền}`, ví dụ `Ví tiền: 1.700.000 đ`.
- **Dữ liệu hiện ra, theo thứ tự từ trên xuống:** (a) tấm báo nhiệm vụ vừa xong nếu có, mục 15; (b) tên nơi và nút Đóng; (c) ví tiền; (d) thẻ bạn rủ chơi đôi, mục 12; (e) nút nói chuyện và dòng nhắc việc, mục 14; (f) các lời nhờ, mục 13; (g) các nút của nơi đó, mục 4 đến 11.
- **Việc người chơi làm được:** đóng. Các việc khác xem từng mục.
- **Trạng thái (6):** (1) chỉ có nút của nơi đó; (2) có thêm khối nhiệm vụ; (3) có thẻ rủ chơi đôi (chỉ khi đi nhóm); (4) có tấm báo nhiệm vụ ở trên cùng; (5) menu trống: người ngồi sau bấm E ở cây xăng hoặc tiệm sửa xe vẫn mở được menu, nhưng chỉ có tên nơi và ví tiền; (6) nội dung dài hơn màn, phải cuộn.
- **Ưu tiên:** 1. Đây là nơi nào, làm được gì. 2. Còn bao nhiêu tiền. 3. Nhiệm vụ ở đây. 4. Nút đóng.
- **Ràng buộc cho người thiết kế:**
  - Tên nơi dài nhất 50 ký tự; nút Đóng phải còn chỗ bên cạnh.
  - Trường hợp dài nhất thứ nhất: **Yên Minh** lúc chưa nhận việc nào, 3 lời nhờ (`❗ Cuốn vở cho lớp học · Thầy Hùng`, `❗ Chín khúc cua · Linh, hoạ sĩ trẻ`, `❗ Người trong tấm ảnh cũ · Bác Quân, thợ ảnh`), một lời đang mở ra đầy đủ (thêm `Nhận`, `🧳 Tự tay chằng hàng`, `Để sau`), cộng nghỉ chân và đi nhanh. Nếu đang chở thùng mật ong tới đây thì còn nút nói chuyện ở trên và dòng lý do dưới nút đi nhanh bị mờ. Tổng cộng 9 nút.
  - Trường hợp dài nhất thứ hai: **Đèo Mã Pí Lèng**, 6 nút: nói chuyện (nhiệm vụ Lời nhắn bên sông), lời nhờ của Cô Lan, nghỉ chân, đi thuyền, tự chèo thuyền, đi nhanh. Nếu đã nhận việc của Cô Lan thì nút lời nhờ đổi thành một dòng nhắc việc.
  - Trường hợp dài thứ ba: **Du Già** mùa hoa đào, 4 nút: nghỉ chân, ném còn, giã bánh dày, đi nhanh; cộng thẻ bạn rủ giã bánh nếu đi nhóm và nút nói chuyện nếu đang làm nhiệm vụ 11.
  - Menu làm game đứng yên. Câu báo ngắn hiện chồng dưới đáy khi menu đang mở.
- **Chỗ dở hiện nay:** một cột nút kem giống hệt nhau, không hình, không phân biệt mua, nghỉ, nhiệm vụ. Bản tiếng Việt chỉ có tên nơi, không ghi loại nơi (bản tiếng Anh thì có, ví dụ `Restaurant · 2 Cô lùn quán`).

### 4. Menu cây xăng (`StopMenu`, loại `fuel`)

- **Khi nào hiện / khi nào đóng:** như mục 3, ở 24 cây xăng.
- **Chữ thật:** `25.000 đ / L`; nút `Đổ đầy bình`; nút `Đổ thêm 1 L`.
- **Dữ liệu hiện ra:** chỉ có giá một lít (25.000 đ, cố định mọi nơi mọi mùa) và ví tiền. Không hiện đang còn bao nhiêu xăng, cũng không hiện đổ đầy hết bao nhiêu tiền. Ví dụ để vẽ: bình còn 2,9 L, đổ đầy là 1,1 L, hết 27.500 đ. Bình cạn đổ đầy hết 100.000 đ (4 L, nhiều nhất có thể). Tiền xăng tính lẻ từng đồng nên sau khi đổ, ví thường thành số lẻ, ví dụ `1.672.569 đ`.
- **Việc người chơi làm được:** đổ đầy, hoặc thêm 1 L (bình gần đầy thì chỉ đổ phần còn thiếu). 0 phút. Không có phím tắt.
- **Trạng thái (6):** (1) bình thường, xong báo `Đã tiếp xăng!`; (2) bình đã đầy: nút vẫn bấm được, báo `Bình xăng đã đầy.`; (3) thiếu tiền nhưng còn hơn 0 đ: đổ được bao nhiêu thì đổ bấy nhiêu, **ví về 0 đ**, vẫn báo `Đã tiếp xăng!`; (4) ví 0 đ: `Không đủ tiền.`; (5) người ngồi sau, người đi bộ: không có nút nào; (6) cây xăng không tên: tiêu đề `Cây xăng · km {x.x}` (6 trong 24 nơi).
- **Ưu tiên:** 1. Còn bao nhiêu xăng, đổ đầy hết bao nhiêu tiền. 2. Đổ đầy. 3. Đổ 1 L.
- **Ràng buộc cho người thiết kế:** tên dài nhất 32 ký tự `Điểm tiếp xăng bổ sung Bạch Đích`. Phần lớn tên là `Petrolimex` (10 nơi) hoặc `PV Oil`. Không nơi nào nhờ việc ở cây xăng.
- **Chỗ dở hiện nay:** phải nhìn vòng xăng mờ phía sau nền tối mới biết còn bao nhiêu. Xe đi được bao xa nữa cũng không nói.

### 5. Menu quán ăn (`StopMenu`, loại `food`)

- **Khi nào hiện / khi nào đóng:** như mục 3, ở 109 quán.
- **Chữ thật:** bốn nút: `Cơm / phở`, `Thắng cố` kèm nhãn `Đặc sản`, `Cháo ấu tẩu` kèm nhãn `Đặc sản`, `Nước / trà`. Dưới mỗi tên là giá, ví dụ `50.000 đ`.
- **Dữ liệu hiện ra:** tên món, nhãn đặc sản, giá. **Không hiện món đó tăng bao nhiêu no, nước, thể lực.** Con số đầy đủ ở Bảng 2. Giá khác nhau theo quán, đổi mỗi ngày game, bước 5.000 đ.
- **Việc người chơi làm được:** bấm món là mua ngay, trừ tiền, chỉ số tăng liền. 0 phút. Mua lại không giới hạn. Không có phím tắt.
- **Trạng thái (6):** (1) mua được, báo `Ăn xong, lên đường thôi!` (câu này hiện cả khi chỉ uống trà); (2) không đủ tiền: nút không mờ, bấm mới báo `Không đủ tiền.`; (3) đã no đầy: vẫn mua được, tiền mất mà chỉ số không tăng, không cảnh báo; (4) quán là nơi làm nhiệm vụ (giao hàng, nói chuyện, ăn cháo): có thêm khối ở mục 14; (5) bị thương: thể lực chỉ lên tới 70 hoặc 40; (6) quán không tên: tiêu đề `Quán ăn · km {x.x}` (48 trong 109 nơi).
- **Ưu tiên:** 1. Món và giá. 2. Món nào giúp mình bây giờ (no, nước, thể lực). 3. Đặc sản.
- **Ràng buộc cho người thiết kế:** luôn đúng 4 món, mọi quán như nhau kể cả quán cà phê hay buffet nướng. Quán ăn không có lời nhờ và không có trò nhỏ. Mua cả 4 món rồi đóng menu là 4 đoạn phim chạy nối nhau, tổng 24 giây.
- **Chỗ dở hiện nay:** không biết món nào no, món nào đỡ khát. Bốn nút như bốn lựa chọn bằng nhau.

### 6. Menu homestay (`StopMenu`, loại `lodging`)

- **Khi nào hiện / khi nào đóng:** như mục 3, ở 90 chỗ ngủ. Mở được bất cứ giờ nào trong ngày.
- **Chữ thật:** `Ngủ đến 06:00 · {giá}`, ví dụ `Ngủ đến 06:00 · 250.000 đ`. Ở 18 homestay có tên chứa chữ "homestay" thêm nút `🎶 Thử thổi khèn`.
- **Dữ liệu hiện ra:** giá một đêm: gốc 200.000 đến 300.000 đ; mùa `Hoa đào, hoa mận` 260.000 đến 390.000 đ; `Tam giác mạch` 280.000 đến 420.000 đ; `Hoa cải vàng` 240.000 đến 360.000 đ; mùa khác như giá gốc. Không hiện ngủ được mấy tiếng, hồi bao nhiêu, có chữa thương không.
- **Việc người chơi làm được:** ngủ tới 06:00 sáng kế tiếp. Thể lực tăng 12,5 mỗi giờ ngủ (ngủ từ 20:00 là đầy). Độ no giảm 4 mỗi giờ, nước giảm 6 mỗi giờ (nhân hệ số độ khó). Vết thương giảm một bậc: nặng thành nhẹ, nhẹ thành khỏi. Ví dụ Phượt thủ, ngủ 20:00 đến 06:00: no −40, nước −60.
- **Trạng thái (6):** (1) ngủ được, báo `Chào buổi sáng!`, đồng hồ nhảy tới 06:00; (2) không đủ tiền: nút không mờ, bấm mới báo `Không đủ tiền.`; (3) đang bị thương: đoạn phim đổi thành cảnh được chăm sóc; (4) có nút thổi khèn (18 nơi); (5) bấm ngủ lần nữa lúc đã 06:00: ngủ trọn 24 giờ, trả tiền lần nữa, mất một ngày, không hỏi lại; (6) chỗ ngủ không tên: `Homestay · km {x.x}` (32 trong 90 nơi, không có thổi khèn).
- **Ưu tiên:** 1. Giá và giờ thức dậy. 2. Hồi thể lực, chữa thương. 3. Sáng dậy sẽ đói và khát.
- **Ràng buộc cho người thiết kế:** tên dài nhất 35 ký tự `Ha Giang Homestay & Jungle Trekking`. Trong 90 chỗ ngủ có cả khách sạn, nhà nghỉ, hostel, nhưng chữ loại chỉ có `Homestay`. Qua ngày mới giá ăn và giá ngủ đổi.
- **Chỗ dở hiện nay:** một nút duy nhất trong hộp trống. Không có gì cho thấy ngủ trưa lúc 13:00 cũng nhảy thẳng tới sáng mai.

### 7. Menu tiệm sửa xe (`StopMenu`, loại `repair`)

- **Khi nào hiện / khi nào đóng:** như mục 3, ở 44 tiệm.
- **Chữ thật:** mỗi lỗi đang có là một nút: `Vá săm · 50.000 đ`, `Sửa phanh · 120.000 đ`, `Thay xích · 150.000 đ`, `Thay nhớt · 100.000 đ`. Xe không lỗi: `Xe không có lỗi cần sửa.`
- **Dữ liệu hiện ra:** tên lỗi và giá. Không hiện độ bền các bộ phận (`Lốp`, `Phanh`, `Xích`, `Nhớt`, mỗi thứ 0 đến 100%) dù game có tính.
- **Việc người chơi làm được:** bấm để sửa lỗi đó: trừ tiền, bộ phận về 100%, hết lỗi, 0 phút. Không bảo dưỡng trước được khi chưa hỏng.
- **Trạng thái (5):** (1) có 1 đến 4 lỗi, mỗi lỗi một nút, sửa xong báo `Đã sửa xe!` và nút đó mất; (2) không lỗi: chỉ có dòng chữ; (3) không đủ tiền: bấm mới báo `Không đủ tiền.`; (4) độ khó Thư giãn: xe không bao giờ hỏng nên luôn là trạng thái 2; (5) người ngồi sau, người đi bộ: không có gì.
- **Ưu tiên:** 1. Xe đang hỏng gì và nó làm xe chậm thế nào. 2. Giá. 3. Sửa ở tiệm tốt hơn tự sửa.
- **Ràng buộc cho người thiết kế:** nhiều nhất 4 nút sửa. Ảnh hưởng của từng lỗi khi chưa sửa: thủng săm tối đa 10 km/h; đứt xích 4 km/h (dắt bộ); máy nóng 25 km/h; phanh chỉ còn nửa lực. Tên tiệm phần lớn là `Sua Xe` (28 trong 44 nơi), 12 nơi không tên.
- **Chỗ dở hiện nay:** khi xe tốt, cả màn chỉ có một dòng chữ. Tên nút là việc sửa (`Vá săm`) chứ không nói xe đang bị gì.

### 8. Menu điểm dừng chính và nghỉ chân (`StopMenu`, 11 điểm)

- **Khi nào hiện / khi nào đóng:** như mục 3, trong 200 m quanh 11 điểm ở Bảng 1b.
- **Chữ thật:** `Nghỉ chân · 30 phút`. Các nút khác: trò nhỏ (mục 11), thuyền (mục 10), đi nhanh (mục 9), lời nhờ (mục 13).
- **Dữ liệu hiện ra:** không có gì về nơi này ngoài tên: không ảnh, không câu giới thiệu, không độ cao, không số km.
- **Việc người chơi làm được:** nghỉ 30 phút, miễn phí: thể lực +7,5, độ no −4, nước −6 (Phượt thủ), đồng hồ +30 phút. Bấm nhiều lần được, mỗi lần 30 phút.
- **Trạng thái (4):** (1) nghỉ xong báo `Đã nghỉ chân!`; (2) thể lực đã đầy: vẫn nghỉ được, chỉ mất giờ và đói thêm; (3) có lời nhờ hoặc việc cần làm ở đây; (4) người đang đi bộ sau khi xuống xe đôi: thêm bảng thuê xe ở mép trái (mục 18) khi đứng ở TP Hà Giang, Yên Minh, Phố cổ Đồng Văn, Mèo Vạc.
- **Ưu tiên:** 1. Mình đang ở đâu (đây là nơi đẹp nhất của chuyến đi). 2. Người nhờ việc. 3. Trò riêng của nơi này. 4. Nghỉ chân. 5. Đi nhanh.
- **Ràng buộc cho người thiết kế:** tên dài nhất 17 ký tự (`Cổng trời Quản Bạ`, `Dinh thự họ Vương`). Loại điểm trong dữ liệu (ngắm cảnh, check-in, nghỉ, ngủ đêm, nổi bật…) **không làm menu khác đi**. Phố cổ Đồng Văn trong dữ liệu là nơi ngủ đêm nhưng menu không có nút ngủ, phải sang homestay bên cạnh. Ghé lần đầu trong 200 m, game đóng dấu vào hộ chiếu nhưng chỉ có tiếng, không có hình báo.
- **Chỗ dở hiện nay:** tới Mã Pí Lèng hay TP Hà Giang đều là một hộp nút như nhau. Biển 3D của mọi điểm dừng đều vẽ hình cái giường.

### 9. Đi nhanh (`StopMenu`, nút trong menu điểm dừng)

- **Khi nào hiện / khi nào đóng:** ở mọi điểm dừng còn điểm kế tiếp trên trục chính. Không có ở Mèo Vạc (cuối trục). Không có với người ngồi sau và người đi bộ. Bấm thành công thì menu đóng và xe đã ở điểm kế.
- **Chữ thật:** `Đi nhanh tới {tên điểm kế}`, ví dụ `Đi nhanh tới Dốc Bắc Sum`. Khi nút mờ, một dòng lý do nằm dưới nút, chỉ hiện lý do đầu tiên theo thứ tự:
  1. `Độ khó Thật không cho phép đi nhanh.`
  2. `Xe đang hỏng — sửa trước đã`
  3. `Kiệt sức — nghỉ trước đã` (thể lực bằng 0)
  4. `Bạn đang chở hàng nhiệm vụ. Giao hết hàng hoặc bỏ việc để đi nhanh.`
- **Dữ liệu hiện ra:** chỉ có tên điểm kế. **Không hiện** số km, số phút, xăng sẽ tốn, thể lực sẽ hao. Để tham khảo, đi nhanh tính như chạy 40 km/h, tức 1,5 phút mỗi km:

  | Chặng | Km | Phút game |
  |---|---|---|
  | TP Hà Giang → Dốc Bắc Sum | 28,5 | 43 |
  | Dốc Bắc Sum → Cổng trời Quản Bạ | 16,0 | 24 |
  | Cổng trời Quản Bạ → Yên Minh | 52,7 | 79 |
  | Yên Minh → Dốc Thẩm Mã | 11,3 | 17 |
  | Dốc Thẩm Mã → Dinh thự họ Vương | 20,3 | 31 |
  | Dinh thự họ Vương → Phố cổ Đồng Văn | 14,2 | 21 |
  | Phố cổ Đồng Văn → Đèo Mã Pí Lèng | 11,1 | 17 |
  | Đèo Mã Pí Lèng → Mèo Vạc | 11,4 | 17 |

- **Việc người chơi làm được:** bấm một lần là tới, không trả tiền, tốn xăng, thể lực, no, nước như chạy thật. Không hỏi lại.
- **Trạng thái (9):** (1) bấm được; (2) đến (5) bốn lý do mờ ở trên; (6) xong: `Đã hoàn tất!`; (7) thiếu xăng: `Không đủ xăng để đi tới điểm kế tiếp.` (chỉ biết sau khi bấm); (8) giữa đường hỏng xe, hết xăng hoặc kiệt sức: dừng lại ở giữa chặng, `Chuyến đi bị gián đoạn, hãy kiểm tra xe và thể lực.`; (9) không làm được: `Không thể thực hiện tại đây.`
- **Ưu tiên:** 1. Đi tới đâu. 2. Tốn gì. 3. Vì sao không đi được.
- **Ràng buộc cho người thiết kế:** chỉ đi được tới **một** điểm kế tiếp. Vừa tới nơi có thể mở ngay thẻ sự kiện. Câu lý do dài nhất 67 ký tự.
- **Chỗ dở hiện nay:** nút trông bấm được nhưng luôn báo `Không thể thực hiện tại đây.` trong các trường hợp: đang quay đầu đi về phía Hà Giang; đang chở bạn ngồi sau; đang ở Cột cờ Lũng Cú hoặc Du Già. Hai điểm này còn ghi sai nơi tới: Lũng Cú ghi `Đi nhanh tới Dốc Bắc Sum`, Du Già ghi `Đi nhanh tới Yên Minh`.

### 10. Đi thuyền sông Nho Quế (`StopMenu`, chỉ ở Đèo Mã Pí Lèng)

- **Khi nào hiện / khi nào đóng:** nằm trong menu Đèo Mã Pí Lèng (km 154,2), mọi mùa, mọi giờ. Đi xong menu vẫn mở, đi lại được nhiều chuyến.
- **Chữ thật:** `Đi thuyền sông Nho Quế (150.000 đ, 3 giờ)`. Khi không đủ tiền: nút mờ và có thêm dòng nhỏ `Không đủ tiền.` ngay trong nút.
- **Dữ liệu hiện ra:** giá 150.000 đ, thời gian 3 giờ. Không hiện: thể lực +45, độ no −24, nước −46 (Phượt thủ).
- **Việc người chơi làm được:** bấm để đi ngay. Trừ 150.000 đ, đồng hồ +3 giờ, tính như nghỉ ngơi. Nếu đang làm nhiệm vụ "Lời nhắn bên sông" ở bước đi thuyền thì chuyến này hoàn thành nhiệm vụ và trả lại 180.000 đ.
- **Trạng thái (4):** (1) đi được; (2) dưới 150.000 đ: mờ, có lý do ngay trong nút (đây là nút duy nhất trong mọi menu báo trước là thiếu tiền, ngoài thẻ sự kiện); (3) xong: `Đã hoàn tất!`; (4) là bước của nhiệm vụ: phía trên menu có dòng `Đi thuyền trên sông Nho Quế`.
- **Ưu tiên:** 1. Đây là trải nghiệm đặc biệt của điểm này. 2. Giá và thời gian. 3. Khác gì với nút tự chèo ngay bên dưới.
- **Ràng buộc cho người thiết kế:** luôn đứng cạnh nút trò chơi `🛶 Tự chèo thuyền (150.000 đ, 3 giờ)`, cùng giá, cùng thời gian. Đi lúc 15:00 thì 18:00 mới xong, lỡ giờ chụp hoàng hôn của nhiệm vụ 10 (17:00 đến 18:00).
- **Chỗ dở hiện nay:** chuyến thuyền đẹp nhất hành trình chỉ là một dòng chữ rồi `Đã hoàn tất!`, không có đoạn phim hay hình. Hai nút thuyền giống hệt nhau, không giải thích khác biệt.

### 11. Nút trò chơi nhỏ trong menu dừng chân (`StopMenu`)

- **Khi nào hiện / khi nào đóng:** hiện theo nơi và mùa trong bảng dưới. Bấm thì menu nhường chỗ cho hộp trò chơi (thuộc phạm vi khác). Chơi xong quay lại đúng menu, đúng nút vừa bấm.
- **Chữ thật, nơi có, phần thưởng:**

  | Nút | Nơi | Mùa | Thưởng khi chơi giỏi |
  |---|---|---|---|
  | `🧵 Thử dệt thổ cẩm` | Cổng trời Quản Bạ | mọi mùa | `Khăn thổ cẩm chàm để đeo ở cổ` |
  | `🎯 Thử ném còn` | Du Già | chỉ Hoa đào, hoa mận | `Quả còn Du Già để treo trên balo` |
  | `🎶 Thử thổi khèn` | Phố cổ Đồng Văn và 18 homestay có chữ "homestay" trong tên | mọi mùa | `+10 thể lực`, lần đầu có thêm kỷ vật `Khèn nhỏ` |
  | `🍡 Thử giã bánh dày` | Mèo Vạc, Du Già | mọi mùa | `1 bánh dày, đã cất vào balo ở mục Lương khô` |
  | `🏸 Thử đánh yến` | Dinh thự họ Vương, Cột cờ Lũng Cú | chỉ Hoa đào, hoa mận | `Danh hiệu “Cao thủ đánh yến”` (hiện ở màn tổng kết) |
  | `🛶 Tự chèo thuyền (150.000 đ, 3 giờ)` | Đèo Mã Pí Lèng | mọi mùa | `Ảnh kỷ niệm sông Nho Quế` |
  | `🧳 Tự tay chằng hàng` | trong lời nhờ có chở hàng, xem mục 13 | theo nhiệm vụ | `Thêm 10.000 đ tiền công, trả khi giao xong hàng` |

- **Dữ liệu hiện ra:** chỉ có hình và tên trò. Không hiện phần thưởng, không hiện hôm nay đã nhận thưởng chưa.
- **Việc người chơi làm được:** bấm để chơi. Miễn phí, trừ chèo thuyền 150.000 đ. Thưởng mỗi trò, mỗi nơi, mỗi ngày game một lần. Kỷ vật (khăn, quả còn, khèn nhỏ) chỉ nhận được một lần duy nhất, lần sau chơi giỏi cũng không thêm. Không có phím tắt.
- **Trạng thái (5):** (1) có nút; (2) không có nút vì sai nơi hoặc sai mùa, không giải thích; (3) nút chèo thuyền **biến mất hẳn** khi ví dưới 150.000 đ (nút đi thuyền bên cạnh thì chỉ mờ đi); (4) chơi xong hoặc bỏ qua, quay lại menu, có thể kèm câu báo ở mục 16; (5) hôm nay đã nhận thưởng: nút vẫn y như cũ.
- **Ưu tiên:** 1. Trò riêng của nơi này. 2. Thưởng gì. 3. Đã nhận hôm nay chưa.
- **Ràng buộc cho người thiết kế:** nhiều nhất 2 trò trong một menu (Du Già mùa hoa đào), chưa kể chằng hàng. Trò chơi có ô `Chế độ dễ` ở màn mở đầu của trò, không ở đây.
- **Chỗ dở hiện nay:** phân biệt với nút thường chỉ bằng một hình nhỏ. Người chơi không biết các trò theo mùa có tồn tại.

### 12. Thẻ bạn rủ chơi đôi (`DuoInvites` trong menu dừng chân)

- **Khi nào hiện / khi nào đóng:** chỉ khi đi nhóm. Một người bạn ở **cùng nơi** đã mở trò giã bánh dày hoặc đánh yến và bấm `Rủ bạn chơi đôi`. Mình phải đang mở menu của nơi đó thì mới thấy thẻ. Lời mời sống 30 giây, hoặc mất sớm hơn khi bạn huỷ hay đã có người khác vào.
- **Chữ thật:** `🍡 {name} rủ bạn giã bánh dày` hoặc `🏸 {name} rủ bạn đánh yến`; dòng nhỏ `Chế độ dễ` nếu bạn chọn chế độ đó; nút `Chơi cùng`. Không biết tên bạn thì {name} là `Bạn cùng chơi`.
- **Dữ liệu hiện ra:** tên bạn, tên trò, chế độ dễ hay thường.
- **Việc người chơi làm được:** bấm `Chơi cùng` để vào ván của bạn. Miễn phí. Không có nút từ chối, chỉ cần không bấm.
- **Trạng thái (4):** (1) không có lời mời, không chừa khoảng trống; (2) một lời mời; (3) nhiều lời mời, mỗi lời một thẻ; (4) bấm trễ: `Lời mời không còn nữa, ván chưa bắt đầu`.
- **Ưu tiên:** 1. Ai rủ, trò gì. 2. Nút vào chơi. Đây là thứ duy nhất trong menu có hạn giờ nên cần thấy ngay.
- **Ràng buộc cho người thiết kế:** thẻ có thể hiện ra hoặc mất đi trong lúc menu đang mở, làm các nút bên dưới xê dịch. Nơi có thể gặp: Mèo Vạc, Du Già (giã bánh); Dinh thự họ Vương, Cột cờ Lũng Cú (đánh yến, mùa hoa đào).
- **Chỗ dở hiện nay:** không cho biết lời mời chỉ còn hiệu lực trong 30 giây. Viền đứt xanh khác hẳn phần còn lại của game.

### 13. Lời nhờ nhiệm vụ (`StopQuests`, khối trong menu dừng chân)

- **Khi nào hiện / khi nào đóng:** ở điểm dừng chính có người nhờ, khi chưa nhận và chưa làm xong việc đó trong chuyến. Bấm tiêu đề để mở ra, bấm lần nữa hoặc `Để sau` để gập lại. Mỗi lúc chỉ mở một lời.
- **Chữ thật khi gập:** `❗ {tên việc} · {người nhờ}`, ví dụ `❗ Thư gửi lên cao nguyên · Anh Tuấn, bưu tá`.
- **Chữ thật khi mở:** lời nhờ (nguyên văn ở Bảng 4); `Tiền thưởng: {tiền}`; `Kỷ vật: {name}` (mỗi kỷ vật một dòng, có thể 0, 1 hoặc 2 dòng); mỗi món hàng một dòng dạng `Túi thư · 4 lít · 2 kg` (hàng nhỏ, tính lít) hoặc `Hai chồng sách vở · 2 chỗ · 18 kg` (hàng cồng kềnh, tính chỗ); nút `Nhận`; nút `🧳 Tự tay chằng hàng` cùng dòng `Xếp khéo có thể được thêm 10.000 đ khi giao xong (mỗi nơi một lần mỗi ngày).`; nút `Để sau`.
- **Dữ liệu hiện ra:** thưởng từ 50.000 đến 200.000 đ. Không hiện: phải đi bao xa, đang giữ mấy việc, balo và giá chở còn chỗ không, giờ nào mới làm được (chỉ có trong lời nói).
- **Việc người chơi làm được:** nhận việc (miễn phí, 0 phút); chằng hàng bằng trò chơi rồi nhận; để sau. Không có phím tắt.
- **Giới hạn mang hàng:** cùng lúc tối đa 3 việc. Hàng nhỏ nằm trong balo 40 lít, 15 kg, tính chung với đồ của mình. Hàng cồng kềnh nằm trên giá sau xe: đi một mình 3 chỗ, 40 kg; đi đôi 1 chỗ, 15 kg.
- **Trạng thái (10):** (1) gập; (2) mở; (3) nhận xong: `Bạn đã nhận việc.` hiện 3,5 giây, lời nhờ biến mất; (4) đủ việc rồi: `Bạn đang giữ đủ 3 việc. Hãy làm xong hoặc bỏ một việc.`; (5) balo hết chỗ: `Balo thiếu chỗ. Bạn hãy bớt đồ trong balo.`; (6) balo quá nặng: `Balo quá nặng. Bạn hãy bớt đồ trong balo.`; (7) giá chở hết chỗ: `Xe thiếu chỗ chằng hàng. Bạn hãy giao bớt hàng hoặc đi một mình.`; (8) giá chở quá nặng: `Hàng trên xe quá nặng. Bạn hãy giao bớt hàng trước.`; (9) lý do khác: `Chưa nhận được việc. Bạn hãy mở lại menu ở nơi người nhờ.`; (10) việc theo mùa: Bà Dính ở Mèo Vạc chỉ có mùa Tam giác mạch, mùa khác không hiện gì. Các câu lỗi (4) đến (9) đứng yên cho tới khi mở lời khác hoặc đóng menu.
- **Bốn câu có trong bộ chữ nhưng hiện không bao giờ tới được màn này** (việc đã nhận, đã xong, sai nơi, sai mùa đều bị ẩn từ trước): `Bạn đã nhận việc này. Hãy làm bước hiện tại.`; `Bạn đã xong việc này. Hãy tìm lời nhờ khác.`; `Bạn cần tới nơi người nhờ để nhận việc.`; `Việc này dành cho mùa khác. Bạn hãy tìm lời nhờ khác.`
- **Ưu tiên:** 1. Người này là ai, nhờ gì. 2. Đi đâu, thưởng gì. 3. Hàng có chở nổi không. 4. Nhận hoặc để sau. 5. Trò chằng hàng.
- **Ràng buộc cho người thiết kế:**
  - Số lời nhờ mỗi nơi: Yên Minh 3; Phố cổ Đồng Văn 2; TP Hà Giang, Dốc Bắc Sum, Cổng trời Quản Bạ, Dinh thự họ Vương, Cột cờ Lũng Cú, Đèo Mã Pí Lèng 1; Mèo Vạc 1 (chỉ mùa Tam giác mạch); Dốc Thẩm Mã, Du Già 0.
  - Tên việc dài nhất 23 ký tự, người nhờ 21 ký tự, lời nhờ 177 ký tự, tên hàng 17 ký tự, tên kỷ vật 19 ký tự.
  - Chằng hàng chỉ có ở 5 việc chở hàng (số 1, 2, 4, 6, 12) và **biến mất** khi không đủ điều kiện nhận, trong khi nút `Nhận` vẫn sáng.
  - Việc số 4 cần 2 chỗ trên giá, đi đôi chỉ có 1 chỗ, nên hai người một xe không bao giờ nhận được.
- **Chỗ dở hiện nay:** không có chân dung người nhờ. Lời kể, thưởng, hàng và nút nối thành một cột chữ đều nhau. Nút `Nhận` không báo trước là sẽ bị từ chối.

### 14. Nói chuyện và nhắc việc (`StopQuests`, khối trong menu dừng chân)

- **Khi nào hiện / khi nào đóng:** ở đúng nơi cần tới của bước đang làm. Nút nói chuyện mất sau khi bấm. Có ở điểm dừng chính và ở vài quán ăn (xem Bảng 4).
- **Chữ thật:** nút `Nói chuyện · {tên việc}`; nhiều việc cùng nơi thì nối bằng dấu phẩy, ví dụ `Nói chuyện · Người trong tấm ảnh cũ, Hạt giống tam giác mạch`. Với bước chụp ảnh, ăn hoặc đi thuyền thì chỉ có một dòng chữ nhắc, ví dụ `Chụp một tấm ảnh ở Cổng trời Quản Bạ`.
- **Dữ liệu hiện ra:** tên việc hoặc câu nhắc của bước. Không hiện sẽ giao món gì, được bao nhiêu tiền.
- **Việc người chơi làm được:** bấm một lần là giao hết hàng và hỏi hết chuyện của mọi việc cần làm ở đây. 0 phút, miễn phí. Bước chụp ảnh phải đóng menu rồi vào chế độ chụp (phím P). Bước ăn cháo bấm món `Cháo ấu tẩu` ngay bên dưới. Bước đi thuyền bấm nút thuyền bên dưới.
- **Trạng thái (4):** (1) có nút nói chuyện cho một việc; (2) cho nhiều việc; (3) chỉ có dòng nhắc; (4) có dòng nhắc nhưng sai giờ: dòng nhắc vẫn y nguyên, làm cũng không được tính, không có lời giải thích.
- **Ưu tiên:** 1. Có người đang chờ mình ở đây. 2. Bấm để giao. 3. Nhắc việc phải làm tại chỗ.
- **Ràng buộc cho người thiết kế:** theo dữ liệu hiện có, nhiều nhất 2 việc cùng nói chuyện ở một nơi: Phố cổ Đồng Văn (việc 6 và 11) và Du Già (việc 11 và 12). Nhãn nút khi đó dài 60 ký tự. Câu nhắc dài nhất 59 ký tự: `Ăn cháo ấu tẩu ở quán Hoa Cương, từ 18 giờ đến trước 23 giờ`.
- **Chỗ dở hiện nay:** nói chuyện mà không thấy người nào. Dòng nhắc trông như chữ mô tả, dễ bỏ qua.

### 15. Báo xong bước nhiệm vụ (`QuestNotice`)

- **Khi nào hiện / khi nào đóng:** ngay sau khi xong một bước. Đóng bằng nút `Đóng`. Trong menu, đóng menu hoặc Esc cũng đóng luôn. Không tự tắt theo giờ, không có phím riêng khi đứng ngoài menu.
- **Ba chỗ hiện:** (a) trong menu, nằm trên cùng, trên cả tên nơi; (b) nổi giữa màn phía dưới khi đang ở ngoài menu; (c) nổi trong chế độ chụp ảnh, ngay dưới thanh tiêu đề. Bốn việc chụp ảnh (số 3, 5, 8, 10) luôn báo ở chỗ (c).
- **Chữ thật, theo thứ tự:** câu nói của người nhận (nguyên văn ở Bảng 4); nếu còn bước sau: `Việc kế tiếp: {bước sau}`; nếu xong hẳn: `Bạn nhận được: {tiền}`; `Hàng bị ngã xe nên tiền thưởng còn một nửa (làm tròn lên nghìn đồng).`; `Kỷ vật: {name}`; `Máy không lưu được kỷ vật.`; nút `Đóng`.
- **Dữ liệu hiện ra:** tiền nhận thật (đã cộng thưởng chằng hàng, đã trừ nửa nếu hàng bị ngã). Chỉ hiện kỷ vật mới, đã có từ chuyến trước thì không hiện lại. **Không ghi ai đang nói.**
- **Việc người chơi làm được:** chỉ có đóng.
- **Trạng thái (8):** (1) xong một bước, còn bước sau; (2) xong hẳn việc; (3) xong nhiều việc một lúc; (4) hàng bị hỏng do ngã nặng (đâm mạnh trên 35 km/h hoặc rơi vực): thưởng còn một nửa; (5) không lưu được kỷ vật; (6) nằm trong menu; (7) nổi ngoài đường, không làm game dừng, xe vẫn chạy được; (8) nổi trong chế độ chụp ảnh.
- **Ưu tiên:** 1. Câu nói và nơi nó đến. 2. Tiền và kỷ vật (đây là lúc vui nhất của nhiệm vụ). 3. Việc kế tiếp. 4. Đóng.
- **Ràng buộc cho người thiết kế:** trường hợp dài nhất: nói chuyện ở Du Già mùa Tam giác mạch, xong cả việc 11 và 12 cùng lúc: 2 câu cảm ơn (136 và 96 ký tự), 2 dòng tiền (`200.000 đ`, `150.000 đ`), 3 kỷ vật (`Khung ảnh cũ`, `Nón lá`, `Hoa cài mũ`), có thể thêm câu hàng hỏng. Tấm nổi bị ẩn khi có đoạn phim, thẻ sự kiện, màn tổng kết, rồi hiện lại. Trên điện thoại tấm nổi đẩy nút mời ghé xuống đáy màn.
- **Chỗ dở hiện nay:** phần thưởng và kỷ vật chỉ là hai dòng chữ, không có hình. Tấm nổi che nhân vật khi đang chạy. Thưởng chằng hàng khéo đã cộng vào tiền nhưng không nói ở đây.

### 16. Câu báo kết quả ngắn (`StopMenu`, `EventCard`: `poi-toast`)

- **Khi nào hiện / khi nào đóng:** sau mỗi việc trong menu, sau khi chọn ở thẻ sự kiện, sau khi đóng trò chơi. Tự tắt sau 3,5 giây. Câu mới thay câu cũ, không xếp hàng.
- **Chữ thật:** toàn bộ ở Bảng 5.
- **Dữ liệu hiện ra:** một câu, không có số tiền vừa trừ hay chỉ số vừa tăng.
- **Việc người chơi làm được:** không có, không bấm được.
- **Trạng thái (3):** (1) câu thành công; (2) câu báo lỗi hoặc thiếu tiền; (3) câu ghép của sự kiện, dạng `{lựa chọn} · Đã hoàn tất!`. Hiện cả ba trông giống hệt nhau.
- **Ưu tiên:** lỗi thiếu tiền cần khác hẳn câu thành công.
- **Ràng buộc cho người thiết kế:** câu dài nhất thường gặp 51 ký tự (`Chuyến đi bị gián đoạn, hãy kiểm tra xe và thể lực.`), nên chừa chỗ tới 64. Nằm đè lên dòng phím tắt và chữ `© OpenStreetMap contributors` ở đáy màn; chữ bản quyền này bắt buộc phải còn đọc được. Nếu vừa chọn xong mà đoạn phim hoặc sự kiện khác mở ra thì câu báo bị mất.
- **Chỗ dở hiện nay:** thành công và thất bại cùng một kiểu. Bấm `Dắt xe` cũng báo `Dắt xe · Đã hoàn tất!` dù chưa sửa được gì.

### 17. Thẻ sự kiện dọc đường (`EventCard`)

- **Khi nào hiện / khi nào đóng:** tự bật lên giữa lúc đang chạy, xe dừng ngay dù đang 60 km/h. **Không đóng được**, phải chọn một nút (Esc bị chặn). Nếu đang trong menu, đoạn phim, chụp ảnh thì thẻ đợi, khi những thứ đó đóng mới hiện. Các thẻ đợi hiện từng cái một.
- **Chữ thật:** hình emoji lớn, tiêu đề, một đoạn lời dẫn, 2 đến 3 nút lựa chọn. Nguyên văn 17 sự kiện ở Bảng 3. Nút bị khoá có dòng nhỏ `Cần {vật phẩm}` (ví dụ `Cần Bộ vá săm`) hoặc `Không đủ tiền.`
- **Nút trò chơi thêm ở cuối thẻ:** `🌽 Tự tay nướng ngô · 20.000 đ` (gánh ngô, khi đủ 20.000 đ); `🛞 Chơi trò vá săm khéo tay` (thủng săm, khi có Bộ vá săm); `🐐 Giúp lùa dê` (đàn dê, lúc nào cũng có).
- **Dữ liệu hiện ra:** chỉ có tên lựa chọn. **Giá tiền, số phút phải chờ, vật phẩm bị dùng mất, thể lực được hay mất đều không ghi trên nút** (nút nướng ngô là ngoại lệ duy nhất có giá).
- **Việc người chơi làm được:** bấm một lựa chọn. `Tab` chuyển, `Enter` hoặc `Space` chọn, nút đầu tiên bấm được đã được chọn sẵn. Không có phím số.
- **Trạng thái (7):** (1) mọi lựa chọn đều bấm được; (2) có lựa chọn khoá vì thiếu đồ; (3) có lựa chọn khoá vì thiếu tiền; (4) có thêm nút trò chơi, nhiều nhất 4 nút (thủng săm); (5) sự kiện không có hình emoji (6 trong 7 sự kiện theo mùa: chợ Tết, trâu, đất đá, mùa gặt, bánh tam giác mạch, sương muối); (6) chọn xong: `{lựa chọn} · Đã hoàn tất!`; (7) thẻ đợi nối nhau, thẻ sau hiện ngay khi thẻ trước đóng.
- **Bao lâu gặp một lần:** sự kiện ngẫu nhiên trung bình mỗi 30 km (Thư giãn), 18 km (Phượt thủ), 12 km (Thật), và cách sự kiện trước ít nhất 5 km. Sự cố xe không bao giờ có ở Thư giãn. Mỗi loại sự cố chỉ ra thẻ **một lần mỗi chuyến**; lần hỏng thứ hai chỉ còn cảnh báo ở trên màn `Xe gặp sự cố! Hãy dừng kiểm tra nhé.` và phải tìm tiệm.
- **Ưu tiên:** 1. Chuyện gì xảy ra. 2. Mỗi lựa chọn được gì mất gì. 3. Vì sao có lựa chọn bị khoá. 4. Trò chơi.
- **Ràng buộc cho người thiết kế:** tiêu đề dài nhất 26 ký tự, lời dẫn 94 đến 132 ký tự, tên lựa chọn dài nhất 27 ký tự. Đi nhóm: mỗi người có thẻ riêng, không cùng lúc; bạn bè chỉ thấy `Đang bận`. Người ngồi sau xe đôi cũng nhận thẻ riêng (chưa rõ khi người lái vẫn chạy tiếp thì ra sao: đọc từ `sim-session.ts:2233`, chưa chơi thử). Thẻ có ít nhất một lựa chọn luôn bấm được dù hết tiền, hết đồ.
- **Chỗ dở hiện nay:** chọn `Gọi thợ vá tới` là mất 150.000 đ và 45 phút mà không được báo trước. Hai nhóm sự kiện, sự cố khẩn và chuyện vui dọc đường, trông giống nhau. Sự kiện theo mùa không có hình.

### 18. Bảng thuê xe (`RentalPanel`)

- **Khi nào hiện / khi nào đóng:** chỉ khi đi nhóm, mình vừa xuống khỏi xe đôi (đang đi bộ, hoặc đi xe ôm đã dừng) và đứng trong 80 m quanh một trong 4 điểm: TP Hà Giang, Yên Minh, Phố cổ Đồng Văn, Mèo Vạc. Tự ẩn khi đi ra xa, khi mở menu, khi có thẻ sự kiện, khi hết chuyến. Không phải hộp chặn màn, game vẫn chạy. Không có phím mở.
- **Chữ thật:** `Điểm thuê xe {name}`, ví dụ `Điểm thuê xe Phố cổ Đồng Văn`. Mỗi xe: tên, `Tốc độ tối đa: {speed} km/h`, `Giá thuê đầy đủ: {price} — bạn tự trả, không chia`, nút `Thuê xe này`. Cuối bảng: `Về bằng xe khách`.
- **Dữ liệu hiện ra:**

  | Xe | Tốc độ tối đa | Giá thuê |
  |---|---|---|
  | `Wave 110` | 60 km/h | 300.000 đ |
  | `Exciter 150` | 80 km/h | 500.000 đ |
  | `XR150` | 70 km/h (leo dốc tốt hơn) | 900.000 đ |

  Không hiện: ví còn bao nhiêu trong bảng, Exciter tốn xăng gấp 1,25 lần, XR150 tốn 1,35 lần nhưng bền hơn.
- **Việc người chơi làm được:** thuê một xe: trừ tiền, có xe đầy bình 4 L, bộ phận còn 70 đến 100%, không lỗi, từ đó đi riêng một mình một xe. Hoặc về bằng xe khách (mục 19).
- **Trạng thái (4):** (1) chọn xe; (2) không đủ tiền: `Không đủ tiền.` thành một dòng chữ dưới danh sách xe, nút vẫn bấm được; (3) không làm được: `Chưa thể thực hiện tại đây.`; (4) thuê xong: bảng biến mất, **không có câu báo nào**.
- **Ưu tiên:** 1. Đang không có xe, thuê ở đây được. 2. Giá so với ví. 3. Tốc độ. 4. Về bằng xe khách.
- **Ràng buộc cho người thiết kế:** hiện nằm mép trái (cách trái 20 px, cách trên 160 px, rộng 330 px), cuộn khi dài. Cùng lúc có nút mời ghé giữa màn vì 4 điểm thuê cũng là điểm dừng, và bảng đi đôi (`Bạn đang đi bộ`, nút `Gọi xe ôm`), thuộc phạm vi khác.
- **Chỗ dở hiện nay:** thuê xong không có phản hồi gì. Trên điện thoại bảng che gần hết bề ngang màn.

### 19. Hộp xác nhận về xe khách (`RentalPanel`)

- **Khi nào hiện / khi nào đóng:** sau khi bấm `Về bằng xe khách` ở mục 18. Đóng bằng `Huỷ` hoặc `Esc`.
- **Chữ thật:** tiêu đề `Về bằng xe khách`; `Về bằng xe khách sẽ kết thúc chuyến đi của riêng bạn. Bạn có muốn về không?`; nút `Huỷ`; nút `Về bằng xe khách`.
- **Dữ liệu hiện ra:** không có giá (xe khách miễn phí).
- **Việc người chơi làm được:** huỷ (nút được chọn sẵn), hoặc đồng ý: chuyến của riêng mình kết thúc, sang màn tổng kết với tiêu đề `Chuyến đi đã kết thúc!`. Bạn bè đi tiếp.
- **Trạng thái (3):** (1) đang hỏi; (2) đồng ý; (3) không thực hiện được: `Chưa thể thực hiện tại đây.` hiện ở bảng thuê xe.
- **Ưu tiên:** 1. Việc này kết thúc chuyến đi. 2. Huỷ.
- **Ràng buộc cho người thiết kế:** đây là câu hỏi xác nhận **duy nhất** trong toàn bộ phần dừng lại. Câu hỏi dài 75 ký tự.
- **Chỗ dở hiện nay:** tiêu đề và nút đồng ý cùng một chữ. Hai nút cùng màu, cùng cỡ.

### 20. Chọn xe khách ở Mèo Vạc (`BusChoice`)

- **Khi nào hiện / khi nào đóng:** khi đi theo chiều từ Hà Giang và tới cuối trục chính ở Mèo Vạc (km 165,6, khoảng 60 m sau điểm dừng Mèo Vạc), hoặc khi tự lái tới Mèo Vạc. Xe dừng hẳn. Chỉ đóng khi chọn một trong hai.
- **Chữ thật:** hình `🚌`; `Tới Mèo Vạc rồi!`; `Nghỉ chân tại Mèo Vạc: về bằng xe khách hoặc đi tiếp vòng Du Già khoảng {km} km.` ({km} là 137); nút `Về bằng xe khách (kết thúc chuyến)`; nút `Đi tiếp vòng Du Già về Hà Giang (~{km} km)`, hiện thành `(~137 km)`; dòng nhỏ `Phím 1 / 2 để chọn · Tab để chuyển · Enter xác nhận · Esc để chờ thêm`.
- **Dữ liệu hiện ra:** chỉ có 137 km. Không hiện: đang mấy giờ, còn bao nhiêu tiền, xăng, nhiệm vụ đang dở (nhiệm vụ 11 và 12 có bước nằm trên vòng Du Già, chọn xe khách là bỏ).
- **Việc người chơi làm được:** phím `1`: về, kết thúc chuyến ngay, miễn phí, không hỏi lại. Phím `2`: đi tiếp. Nút đầu được chọn sẵn.
- **Trạng thái (4):** (1) đang chờ chọn; (2) về xe khách, sang màn tổng kết `Về tới Mèo Vạc rồi!`; (3) đi tiếp: hộp đóng, không hỏi lại cho tới khi quay ngược hơn 200 m rồi tới lần nữa; (4) người ngồi sau xe đôi: có vẻ cũng thấy hộp này trên máy mình (chưa rõ, `sim-session.ts:2302-2320` không kiểm vai, chưa chơi thử).
- **Ưu tiên:** 1. Đã đi hết trục chính, đây là lúc ăn mừng. 2. Hai hướng đi. 3. Một hướng kết thúc chuyến. 4. Phím tắt.
- **Ràng buộc cho người thiết kế:** lời dẫn dài 79 ký tự khi điền 137, nút dài nhất 41 ký tự (xuống 2 dòng trên điện thoại). Menu điểm dừng Mèo Vạc (mục 8) là thứ khác, mở bằng E ở gần đó. Đang chơi mùa Tam giác mạch thì ở Mèo Vạc còn có Bà Dính nhờ việc chở về Du Già; bấm xe khách là lỡ.
- **Chỗ dở hiện nay:** ghi `Esc để chờ thêm` nhưng Esc không làm gì cả. Nút kết thúc chuyến đứng đầu và được chọn sẵn, nhấn Enter nhầm là hết chuyến.

### 21. Đoạn phim ngắn sau khi đóng menu (`CutsceneOverlay`)

- **Khi nào hiện / khi nào đóng:** sau khi đóng menu, mỗi việc vừa làm một đoạn, chạy nối nhau. Làm một việc nhiều lần trong một lần ghé chỉ có một đoạn. Bỏ qua bằng `Space` hoặc `Esc`, hoặc chạm nút.
- **Chữ thật:** nút `Bỏ qua` kèm `Space / Esc`. Phụ đề:

  | Việc | Dài | Phụ đề |
  |---|---|---|
  | Đổ xăng | 6 giây | `Đổ thêm xăng rồi mình qua đèo nhé.` → `Xong rồi, chúc lên đường bình an!` |
  | Cơm / phở | 6 giây | `Phở nóng đây, mời bạn ngồi ăn.` → `Bát phở nóng, ấm bụng giữa đường đèo.` |
  | Thắng cố | 6 giây | `Thắng cố còn nóng, mời bạn dùng nhé.` → `Ngồi bên nồi thắng cố, nghe chuyện phiên chợ.` |
  | Cháo ấu tẩu | 6 giây | `Cháo ấu tẩu nóng đây, ăn chậm thôi nhé.` → `Vị đắng nhẹ, bát cháo ấm giữa trời se lạnh.` |
  | Nước / trà | 6 giây | `Mời bạn chén trà nóng, nghỉ chân chút đã.` → `Nhấp chén trà, ngắm mây qua núi.` |
  | Ngủ homestay | 7 giây | `Vào nhà nghỉ chân, bạn ơi!` → `Đèn đã thắp, ngủ ngon nhé.` → `Sáng rồi, chúc bạn thượng lộ bình an!` |
  | Ngủ khi bị thương | 7 giây | `Vào nghỉ nhé, để nhà mình chăm cho.` → `Băng lại rồi, cứ yên tâm ngủ nhé.` → `Khỏe hơn rồi, cảm ơn nhà mình nhé!` |
  | Sửa xe | 6 giây | `Chờ chút nhé, mình siết lại con ốc này.` → `Xe ổn rồi, đi đường vui nhé!` |
  | Nghỉ chân | 6 giây | `Dừng bên đường, thả lỏng đôi chân nào.` → `Nghỉ chân chút đã, bà con bản vẫy tay chào.` |

- **Dữ liệu hiện ra:** chỉ có phụ đề. Không có tên nơi, tên quán.
- **Việc người chơi làm được:** xem hoặc bỏ qua. Không tốn thêm giờ game.
- **Trạng thái (3):** (1) một đoạn; (2) nhiều đoạn nối nhau, bỏ qua chỉ bỏ đoạn đang chạy; (3) xong hết: về lại đường, hoặc thẻ sự kiện đang chờ mở ra.
- **Ưu tiên:** 1. Hình. 2. Phụ đề. 3. Nút bỏ qua.
- **Ràng buộc cho người thiết kế:** mọi thứ trên màn (đồng hồ, bản đồ, câu báo ngắn) ẩn khi phim chạy, chỉ còn hai dải đen, phụ đề, nút bỏ qua. Đi thuyền và mọi sự kiện không có phim. Đoạn phim nướng ngô có sẵn (`Ngô vừa chín tới, thơm lắm nhé!`) nhưng trong game không bao giờ được gọi tới.
- **Chỗ dở hiện nay:** câu `Ăn xong, lên đường thôi!` hiện trước, rồi mới tới phim đang ngồi ăn.

---

## Phần 2. Bảng tra

### Bảng 1. Mọi loại nơi dừng

Tổng 267 quán các loại lấy từ bản đồ thật, cộng 11 điểm dừng chính. **Không nơi nào đóng cửa ban đêm**, không có giờ mở cửa, không có câu báo đóng cửa. Không có loại "làng bản", chợ, tạp hoá hay trạm y tế riêng. Vật phẩm chỉ mua được ở màn chuẩn bị trước chuyến, dọc đường không có cửa hàng.

| Loại (hình đang dùng) | Số nơi | Không tên | Menu có | Giá | Thời gian | Tác dụng |
|---|---|---|---|---|---|---|
| `Cây xăng` (⛽) | 24 | 6 | `Đổ đầy bình`, `Đổ thêm 1 L` | 25.000 đ / L, đầy bình cạn 100.000 đ | 0 phút | Xăng tới tối đa 4 L |
| `Quán ăn` (🍜) | 109 | 48 | 4 món, Bảng 2 | 10.000 đến 115.000 đ | 0 phút | Độ no, nước, thể lực |
| `Homestay` (🛏) | 90 | 32 | `Ngủ đến 06:00`, có nơi thêm `🎶 Thử thổi khèn` | 200.000 đến 420.000 đ tuỳ mùa | tới 06:00 sáng kế | Thể lực +12,5/giờ, thương giảm một bậc, no −4/giờ, nước −6/giờ |
| `Tiệm sửa xe` (🔧) | 44 | 12 | nút theo lỗi đang có | 50.000 / 120.000 / 150.000 / 100.000 đ | 0 phút | Hết lỗi, bộ phận về 100% |
| `Điểm dừng` (biển vẽ cái giường) | 11 | 0 | Bảng 1b | nghỉ miễn phí | 30 phút | Thể lực +7,5, no −4, nước −6 |
| Điểm thuê xe | 4 (trùng điểm dừng) | 0 | mục 18, chỉ khi đang đi bộ | 300.000 / 500.000 / 900.000 đ | 0 phút | Có xe mới đầy bình |

Theo con đường:

| Đường | Dài | Quán ăn | Homestay | Tiệm sửa xe | Cây xăng |
|---|---|---|---|---|---|
| `Hà Giang → Mèo Vạc (QL4C)`, trục chính | 165,6 km | 67 | 65 | 25 | 13 |
| `Mèo Vạc → Du Già → TP Hà Giang (ĐT.176, QL34)`, vòng Du Già | 137,2 km | 33 | 18 | 14 | 11 |
| `Ngã ba Lũng Cú → Cột cờ Lũng Cú` | 16,3 km | 5 | 6 | 2 | 0 |
| `Sà Phìn → Ngã ba Lũng Cú` | 10,7 km | 4 | 0 | 3 | 0 |
| `Đồng Văn → Ma Lé → Ngã ba Lũng Cú` | 6,9 km | 0 | 1 | 0 | 0 |

Tên thật để điền vào bản vẽ. Quán ăn: `2 Cô lùn quán`, `Cơm Cầu Cán Tỷ`, `Dô Nhung - Com Phò Bún`, `Anh Em - Lẩu, Buffet Nướng`, `Highlands Coffee`, `Mrs Tuyen`. Homestay: `Tày Cốc Pảng Homestay`, `Du Già Thu’s Homestay`, `Nhà nghỉ Hoa Đá`, `LŨNG HỒ HOTEL`, `Ma Lé Homestay`. Cây xăng: `Petrolimex Quang Trung`, `Petrolimex`, `PV Oil`. Tiệm sửa xe: `Honda Đức Hải`, `Sua Xe`, `Chien Motor`.

### Bảng 1b. 11 điểm dừng chính

Mọi điểm đều có `Nghỉ chân · 30 phút`. Cột "Đứng ở đó có gì" tả mô hình 3D trong game để vẽ minh hoạ.

| Điểm dừng | Km | Đứng ở đó có gì | Lời nhờ | Trò riêng | Khác |
|---|---|---|---|---|---|
| `TP Hà Giang` | 0 (nơi xuất phát) | Cột mốc Km 0 to, đầu đỏ thân trắng, sân lát đá, hai bồn hoa | Việc 1 | | Thuê xe. Đi nhanh tới Dốc Bắc Sum |
| `Dốc Bắc Sum` | 28,5 | Sàn gỗ ngắm cảnh có lan can, trụ đá nhọn, ghế băng, giỏ hoa, nhìn xuống thung lũng | Việc 2 | | Đi nhanh tới Cổng trời Quản Bạ |
| `Cổng trời Quản Bạ` | 44,5 | Chòi vọng cảnh mái cong, bia đá; xa hơn là Núi Đôi với ruộng quanh chân | Việc 3 | Dệt thổ cẩm | Đi nhanh tới Yên Minh |
| `Yên Minh` | 97,2 | Rừng thông cao quanh ngôi nhà tường đất mái ngói, ghế băng | Việc 4, 5, 11 | | Thuê xe. Đi nhanh tới Dốc Thẩm Mã |
| `Dốc Thẩm Mã` | 108,6 | Chòi nhỏ mái ngói, ụ đá xếp, giỏ hoa, giữa hai vách núi | không | | Đi nhanh tới Dinh thự họ Vương |
| `Dinh thự họ Vương` | 128,9 | Dinh thự cổ nhiều lớp mái ngói xám quanh sân | Việc 6 | Đánh yến (hoa đào) | Đi nhanh tới Phố cổ Đồng Văn |
| `Phố cổ Đồng Văn` | 143,1 | Dãy nhà hai tầng tường vàng, lan can gỗ, đèn lồng đỏ | Việc 7, 9 | Thổi khèn | Thuê xe. Đi nhanh tới Đèo Mã Pí Lèng |
| `Đèo Mã Pí Lèng` | 154,2 | Sân ngắm cảnh xây nhô ra hẻm vực, tường chắn cao, bia đá, chòi | Việc 10 | Tự chèo thuyền | Đi thuyền. Đi nhanh tới Mèo Vạc |
| `Mèo Vạc` | 165,6 | Chợ mái dài với bốn sạp trái cây, hai nhà phía sau | Việc 12 (mùa Tam giác mạch) | Giã bánh dày | Thuê xe. Không có đi nhanh. Hộp chọn xe khách ngay sau đó |
| `Cột cờ Lũng Cú` | 16,3 của đường lên Lũng Cú | Đồi cao, tháp đá có phù điêu, lá cờ đỏ sao vàng lớn | Việc 8 | Đánh yến (hoa đào) | Nút đi nhanh ghi sai nơi tới, bấm luôn lỗi |
| `Du Già` | 69,8 của vòng Du Già | Ba nhà mái lá, ruộng bậc thang nhỏ | không | Ném còn (hoa đào), giã bánh dày | Nút đi nhanh ghi sai nơi tới, bấm luôn lỗi |

### Bảng 2. Món ăn và đồ uống

Mọi quán bán đúng bốn món này. Giá ngẫu nhiên theo quán và theo ngày, bước 5.000 đ. Mùa `Hoa cải vàng` và ba mùa còn lại dùng giá thường. Cột tác dụng là con số thật sau khi ăn (đặc sản đã nhân 1,5). Chỉ số không vượt 100. Mua xong tính ngay, 0 phút.

| Món | Nhãn | Giá thường | Mùa hoa đào | Mùa tam giác mạch | Độ no | Nước | Thể lực |
|---|---|---|---|---|---|---|---|
| `Cơm / phở` | | 40.000–60.000 đ | 45.000–65.000 đ | 50.000–70.000 đ | +35 | +10 | +5 |
| `Thắng cố` | `Đặc sản` | 65.000–95.000 đ | 70.000–105.000 đ | 80.000–115.000 đ | +60 | +22,5 | +15 |
| `Cháo ấu tẩu` | `Đặc sản` | 30.000–50.000 đ | 35.000–55.000 đ | 35.000–60.000 đ | +37,5 | +30 | +15 |
| `Nước / trà` | | 10.000–20.000 đ | 10.000–20.000 đ | 10.000–25.000 đ | 0 | +35 | 0 |

Đáng chú ý cho người vẽ: `Cháo ấu tẩu` thường rẻ hơn `Cơm / phở` mà lợi hơn ở cả ba chỉ số. Game không cho người chơi biết điều đó.

Đồ ăn có được từ sự kiện, không phải ở quán: ngô nướng 20.000 đ (no +20), bánh tam giác mạch 20.000 đ (no +20), cháo chợ Tết 20.000 đ (no +20, nghỉ 20 phút), nước ở quán trú mưa 20.000 đ (nước +10, nghỉ 60 phút), trà được mời, miễn phí (nước +20, thể lực +5, nghỉ 20 phút), nước ruộng gặt, miễn phí (nước +15, nghỉ 15 phút), bát nước của người chăn dê (nước +15).

Đồ mang sẵn trong balo để so sánh (dùng ở màn balo, không phải ở quán): `Nước 1,5 L` nước +40; `Lương khô` no +25, thể lực +5 (một bánh dày thưởng cũng tính như vậy); `Túi cứu thương` thể lực +15 và vết thương giảm một bậc.

### Bảng 3. 17 sự kiện dọc đường

**Cách tính chung.** Mỗi phút chờ đều làm đói và khát như ở mục 0.2: 30 phút là no −4, nước −6 (Phượt thủ). "Nghỉ" nghĩa là chờ mà được hồi thể lực, +15 mỗi giờ (20 phút +5, 30 phút +7,5, 60 phút +15). "Chờ" là đứng không, thể lực giảm nhẹ. Các con số cộng trừ ghi dưới đây là phần thêm vào ngoài cách tính đó.

**Sửa ở thẻ sự kiện yếu hơn sửa ở tiệm.** Mọi lựa chọn sửa trong thẻ, kể cả gọi thợ 150.000 đ hay cứu hộ 300.000 đ, chỉ đưa bộ phận lên ít nhất 50%, dễ hỏng lại. Tiệm sửa xe đưa về 100% với giá 50.000 đến 150.000 đ. Thẻ không nói điều này.

**Vật phẩm:** `Bộ vá săm` và `Bộ dụng cụ` bị dùng mất một bộ mỗi lần chọn. `Áo mưa bộ`, `Áo ấm`, `Máy ảnh`, `Sạc dự phòng` chỉ cần có trong balo, không mất.

#### Nhóm A. Sự cố xe (không có ở Thư giãn, mỗi loại một lần mỗi chuyến)

**A1. 🛞 `Săm xe bị thủng`** (xe đang bị giới hạn 10 km/h)
Lời dẫn: `Một chiếc đinh nhỏ làm chuyến đi phải dừng lại. Bạn có thể tự vá, nhờ thợ địa phương, hoặc dắt xe tìm tiệm.`
- `Tự vá săm`: cần `Bộ vá săm` (mất 1 bộ). 0 đ. Chờ 20 phút. Hết lỗi.
- `Gọi thợ vá tới`: 150.000 đ. Chờ 45 phút. Hết lỗi.
- `Dắt xe tìm tiệm`: 0 đ, 0 phút. Không sửa gì, xe vẫn tối đa 10 km/h.
- `🛞 Chơi trò vá săm khéo tay`: chỉ hiện khi có `Bộ vá săm` (mất 1 bộ). Chơi giỏi thì chờ 10 phút thay vì 20.

**A2. 🔧 `Xích xe tuột`** (xe chỉ còn dắt bộ 4 km/h)
Lời dẫn: `Xích xe cần được nối lại trước khi đi tiếp. Hãy chọn cách sửa phù hợp với hành trang và túi tiền.`
- `Tự nối xích`: cần `Bộ dụng cụ` (mất 1 bộ). 0 đ. Chờ 30 phút. Hết lỗi.
- `Gọi xe cứu hộ`: 300.000 đ. Chờ 90 phút. Hết lỗi.
- `Dắt xe`: 0 đ, 0 phút. Không sửa gì, vẫn 4 km/h.

**A3. 🛑 `Phanh nóng lên`** (phanh chỉ còn nửa lực)
Lời dẫn: `Phanh cần được kiểm tra trước khi xuống đèo. Dừng nghỉ một lúc hoặc chỉnh lại bằng bộ dụng cụ.`
- `Dừng cho phanh nguội`: 0 đ. Nghỉ 30 phút. Hết lỗi.
- `Chỉnh phanh`: cần `Bộ dụng cụ` (mất 1 bộ). 0 đ. Chờ 10 phút. Hết lỗi.

**A4. ♨️ `Động cơ quá nóng`** (xe tối đa 25 km/h)
Lời dẫn: `Động cơ nóng sau đoạn đường dài. Nghỉ cho máy nguội rồi đi tiếp, hoặc tiếp tục thật thận trọng.`
- `Nghỉ cho máy nguội`: 0 đ. Nghỉ 40 phút. Hết lỗi.
- `Đi tiếp chậm`: 0 đ, 0 phút. Không sửa gì, vẫn 25 km/h.

#### Nhóm B. Thời tiết (mỗi loại một lần mỗi chuyến, có ở mọi độ khó)

**B1. 🌧 `Mưa bắt đầu rơi`** (lúc trời chuyển từ tạnh sang mưa)
Lời dẫn: `Mưa ghé qua cung đường núi. Bạn có thể mặc áo mưa, trú chân ở quán ven đường hoặc tiếp tục dưới mưa.`
- `Mặc áo mưa`: cần `Áo mưa bộ`. 0 đ, 0 phút. Không mất gì.
- `Trú mưa ở quán`: 20.000 đ. Nghỉ 60 phút. Nước +10.
- `Đội mưa đi tiếp`: 0 đ, 0 phút. Thể lực −10.

**B2. 🌫 `Sương phủ Mã Pí Lèng`** (có sương và ở trong 8 km quanh Đèo Mã Pí Lèng)
Lời dẫn: `Mây sương ôm lấy triền núi, làm tầm nhìn ngắn lại. Đi chậm và dành thời gian quan sát đường nhé.`
- `Bật đèn đi chậm`: 0 đ. Chờ 20 phút.
- `Mặc áo ấm chờ sương tan`: cần `Áo ấm`. 0 đ. Nghỉ 45 phút. Thể lực +5.
- `Đi tiếp cẩn thận`: 0 đ, 0 phút. Thể lực −10.

#### Nhóm C. Gặp gỡ dọc đường, mọi mùa (ngẫu nhiên)

**C1. 🌽 `Gánh ngô nướng bên đường`** (hay gặp nhất, tối đa 2 lần mỗi chuyến)
Lời dẫn: `Hương ngô nướng thơm bên đường, người bán niềm nở mời bạn ghé. Một món ăn nhỏ có thể tiếp thêm sức cho chặng sau.`
- `Mua ngô nướng`: 20.000 đ, 0 phút. No +20.
- `Cảm ơn rồi đi`: không gì cả.
- `🌽 Tự tay nướng ngô · 20.000 đ`: hiện khi đủ 20.000 đ. No +20, chơi giỏi thêm no +8 và thể lực +5.

**C2. 🍵 `Chén trà ven đường`** (tối đa 2 lần)
Lời dẫn: `Một lời mời uống trà thân tình giúp bạn có dịp nghỉ chân. Hãy thong thả trò chuyện hoặc xin phép đi tiếp.`
- `Ngồi uống trà`: 0 đ. Nghỉ 20 phút. Nước +20, thể lực +5.
- `Cảm ơn, xin phép đi tiếp`: không gì cả.

**C3. 📸 `Lời chào bên đường`** (tối đa 1 lần)
Lời dẫn: `Các em nhỏ vui vẻ chào bạn khi bạn đi qua. Nếu muốn chụp ảnh, hãy hỏi ý kiến và tôn trọng sự riêng tư của các em.`
- `Chụp ảnh cùng`: cần `Máy ảnh`. 0 đ, 0 phút. Thể lực +5.
- `Vẫy tay chào`: không gì cả.

**C4. 🗺 `Phân vân ở ngã rẽ`** (ít gặp, tối đa 1 lần; có thể hiện cả ở chỗ không có ngã rẽ)
Lời dẫn: `Con đường phía trước chia thành hai lối. Bạn có thể xem bản đồ hoặc hỏi người dân gần đó một cách lịch sự.`
- `Mở bản đồ điện thoại`: cần `Sạc dự phòng`. 0 đ, 0 phút.
- `Hỏi đường bà con`: 0 đ. Chờ 15 phút.

#### Nhóm D. Theo mùa (ngẫu nhiên)

**D1. `Chợ phiên ngày Tết`** (chỉ Hoa đào, hoa mận; tối đa 1 lần; không có hình)
Lời dẫn: `Cành đào hồng khoe sắc bên chợ phiên vùng cao. Một quán nhỏ mời bạn ghé ăn bát cháo nóng trước khi lên đường.`
- `Ghé ăn cháo, nghỉ chân`: 20.000 đ. Nghỉ 20 phút. No +20.
- `Ngắm chợ rồi đi tiếp`: không gì cả.

**D2. `Trâu qua đường mùa nước đổ`** (chỉ Mùa nước đổ; tối đa 1 lần; không có hình)
Lời dẫn: `Người dân đang dắt trâu ra ruộng bậc thang vừa dẫn nước. Bạn có thể chờ cả đàn qua hoặc hỏi chủ trâu để dắt xe qua lối trống.`
- `Dừng xe chờ trâu qua`: 0 đ. Nghỉ 10 phút.
- `Hỏi chủ trâu rồi dắt xe qua`: 0 đ. Chờ 5 phút. Thể lực −5.

**D3. 🐐 `Đàn dê qua đường`** (mọi mùa trừ Mùa nước đổ; tối đa 2 lần)
Lời dẫn: `Một đàn dê đứng gặm cỏ ngay lề đường, người chăn dê vẫy bạn từ phía bên kia. Bạn có thể chờ đàn dê qua hoặc giúp lùa chúng sang.`
- `Dừng xe chờ dê qua`: 0 đ. Nghỉ 10 phút.
- `Dắt xe vòng qua đàn dê`: 0 đ. Chờ 5 phút. Thể lực −5.
- `🐐 Giúp lùa dê`: 0 đ. Nghỉ 10 phút. Chơi giỏi: `+15 nước uống`, lần đầu có thêm kỷ vật `Chuông dê`.

**D4. `Đất đá sau cơn mưa`** (chỉ Hè lúa xanh; ít gặp; tối đa 1 lần; không có hình)
Lời dẫn: `Một ít đất đá tràn xuống đường sau mưa hè. Đội dọn đường đã có mặt, bạn chờ ở chỗ an toàn hoặc phụ chuyển đá nhỏ theo hướng dẫn.`
- `Nghỉ chờ dọn đường`: 0 đ. Nghỉ 30 phút.
- `Phụ dọn đá nhỏ`: 0 đ. Chờ 20 phút. Thể lực −10.

**D5. `Lời mời giữa mùa gặt`** (chỉ Mùa lúa chín; tối đa 2 lần; không có hình)
Lời dẫn: `Những thửa ruộng vàng đang vào vụ gặt. Người dân mời bạn uống nước bên bờ ruộng; nếu muốn chụp ảnh, hãy hỏi ý kiến trước.`
- `Ngồi uống nước cùng bà con`: 0 đ. Nghỉ 15 phút. Nước +15.
- `Xin phép chụp ảnh mùa gặt`: cần `Máy ảnh`. 0 đ. Chờ 10 phút. Thể lực +5.
- `Cảm ơn rồi đi tiếp`: không gì cả.

**D6. `Bánh nóng bên đồi hoa`** (chỉ Tam giác mạch; hay gặp; tối đa 2 lần; không có hình)
Lời dẫn: `Bên đồi tam giác mạch, hương bánh nướng thơm từ một quán ven đường. Bạn có thể mua chiếc bánh nóng để lót dạ.`
- `Mua bánh tam giác mạch`: 20.000 đ, 0 phút. No +20.
- `Chào người bán rồi đi tiếp`: không gì cả.

**D7. `Sương muối bên ruộng cải`** (chỉ Hoa cải vàng; ít gặp; tối đa 1 lần; không có hình)
Lời dẫn: `Sáng sớm tháng Chạp, sương muối phủ trắng ven ruộng cải vàng, mặt đường trơn. Bạn có thể chờ nắng lên hoặc dắt xe chậm qua đoạn này.` (thẻ có thể hiện cả buổi chiều hay ban đêm, dù lời dẫn nói sáng sớm)
- `Nghỉ chờ nắng lên`: 0 đ. Nghỉ 30 phút.
- `Dắt xe qua đoạn trơn`: 0 đ. Chờ 15 phút.

### Bảng 4. 12 nhiệm vụ (lời nhờ)

**Luật chung.** Người nhờ luôn ở điểm dừng chính. Nhận miễn phí. Không có hạn chót trong chuyến, nhưng ba việc có khung giờ. Bỏ việc giữa chừng được (ở sổ nhiệm vụ), nhận lại được. Ngã nặng khi đang chở hàng thì thưởng còn một nửa. Mỗi việc làm một lần mỗi chuyến; kỷ vật chỉ nhận một lần duy nhất, chuyến sau làm lại chỉ được tiền.

Chỉ 5 người có ghi nghề trong chữ của game: Anh Tuấn, Cô Sinh, Linh, Cô Lan, Bác Quân. Người khác chỉ có tên. **Người nhận ở cuối không có tên trong dữ liệu**; phần "ai nói" dưới đây suy từ lời thoại.

| Số | Tên việc | Người nhờ, nơi nhờ | Phải làm | Thưởng | Kỷ vật (chỗ đeo) |
|---|---|---|---|---|---|
| 1 | `Thư gửi lên cao nguyên` | `Anh Tuấn, bưu tá`, TP Hà Giang | chở hàng | 60.000 đ | `Sticker Km 0` (dán xe) |
| 2 | `Mẻ mật ong đầu mùa` | `Cô Sinh, nuôi ong`, Dốc Bắc Sum | chở hàng, 2 nơi | 110.000 đ | không |
| 3 | `Núi đôi cho bà` | `Bà Mai`, Cổng trời Quản Bạ | chụp ảnh tại chỗ | 50.000 đ | `Móc khoá quả còn` (balo) |
| 4 | `Cuốn vở cho lớp học` | `Thầy Hùng`, Yên Minh | chở hàng nặng | 160.000 đ | `Vòng tay chỉ màu` (cổ tay) |
| 5 | `Chín khúc cua` | `Linh, hoạ sĩ trẻ`, Yên Minh | chụp ảnh 05:00 đến trước 08:00 | 80.000 đ | không |
| 6 | `Sợi lanh dệt dở` | `Chị Mỷ`, Dinh thự họ Vương | chở hàng | 80.000 đ | `Khăn thổ cẩm` (cổ) |
| 7 | `Bát cháo đêm phố cổ` | `Bác Thành`, Phố cổ Đồng Văn | ăn cháo 18:00 đến trước 23:00 | 70.000 đ | không |
| 8 | `Lá cờ trên đỉnh` | `Chú Páo`, Cột cờ Lũng Cú | chụp ảnh dáng `Dang tay` | 60.000 đ | `Sticker Cột cờ` (dán xe) |
| 9 | `Lời nhắn bên sông` | `Chị Hoa`, Phố cổ Đồng Văn | nhắn tin rồi đi thuyền | 180.000 đ (đi thuyền tốn 150.000 đ) | không |
| 10 | `Hoàng hôn Mã Pí Lèng` | `Cô Lan, làm bưu thiếp`, Đèo Mã Pí Lèng | chụp ảnh 17:00 đến trước 18:00 | 90.000 đ | `Khung ảnh hoàng hôn` (khung ảnh) |
| 11 | `Người trong tấm ảnh cũ` | `Bác Quân, thợ ảnh`, Yên Minh | hỏi thăm 4 nơi | 200.000 đ | `Khung ảnh cũ` (khung ảnh), `Nón lá` (đầu) |
| 12 | `Hạt giống tam giác mạch` | `Bà Dính`, Mèo Vạc, chỉ mùa Tam giác mạch | chở hàng, 2 nơi | 150.000 đ | `Hoa cài mũ` (đầu) |

Làm hết cả 12 việc được 1.290.000 đ.

**Lời thoại nguyên văn theo từng bước**

**Việc 1. `Thư gửi lên cao nguyên`**
- Anh Tuấn nhờ: `Xe thư hôm nay hỏng giữa đường rồi. Bạn đi lên Quản Bạ thì mang giúp tôi túi thư này nhé? Có người chờ thư con cả tháng nay.`
- Hàng: `Túi thư · 4 lít · 2 kg` (trong balo). Có trò chằng hàng.
- Bước 1: `Mang túi thư tới Cổng trời Quản Bạ`. Xong bằng nút nói chuyện trong menu Cổng trời Quản Bạ.
- Kết (người nhận thư, không có tên): `Thư đến rồi! Cảm ơn bạn nhé. Đọc xong thư này chắc bác ấy vui cả tuần.`

**Việc 2. `Mẻ mật ong đầu mùa`**
- Cô Sinh nhờ: `Mẻ mật đầu mùa đây, thơm lắm! Cô có hũ nhỏ gửi quán ven đường gần Bạch Đích, còn thùng to gửi chợ Yên Minh. Đi chậm qua ổ gà giúp cô nhé.`
- Hàng: `Hũ mật ong · 2 lít · 2.5 kg` (balo) và `Thùng mật ong · 1 chỗ · 10 kg` (giá sau xe). Có trò chằng hàng.
- Bước 1: `Giao hũ mật ong cho quán ven đường gần Bạch Đích`. Quán này không có tên, người chơi thấy tiêu đề `Quán ăn · km 79.4`. Xong trong menu quán ăn. Chủ quán (suy từ lời) nói: `Hũ mật của cô Sinh đây rồi. Uống ngụm nước đã, còn thùng to thì xuống Yên Minh nhé.`
- Bước 2: `Giao thùng mật ong ở Yên Minh`. Xong trong menu Yên Minh.
- Kết (người ở chợ, không có tên): `Thùng mật còn nguyên, không rớt giọt nào! Cháu đi khéo thật.` (câu này vẫn nói y như vậy khi hàng đã bị ngã và thưởng còn một nửa)

**Việc 3. `Núi đôi cho bà`**
- Bà Mai nhờ: `Mắt bà kém rồi, nhìn xa chỉ thấy mờ mờ. Cháu chụp giúp bà một tấm ở Cổng trời này nhé? Bà gửi cho đứa cháu đang học dưới xuôi.`
- Bước 1: `Chụp một tấm ảnh ở Cổng trời Quản Bạ`. Đóng menu, nhấn P, chụp dáng nào cũng được. Báo nổi trong chế độ chụp ảnh.
- Kết (Bà Mai): `Để bà đưa sát lại xem nào... Đẹp quá. Cháu bà sẽ nhớ nhà lắm đây.`

**Việc 4. `Cuốn vở cho lớp học`**
- Thầy Hùng nhờ: `Lớp học trên Lũng Cú sắp hết vở rồi. Tôi có hai chồng sách vở với một hộp bút màu, hơi nặng và cồng kềnh. Bạn chở lên giúp các em được không?`
- Hàng: `Hai chồng sách vở · 2 chỗ · 18 kg` (giá sau xe) và `Hộp bút màu · 2 lít · 1 kg` (balo). Có trò chằng hàng. Đi đôi không nhận được.
- Bước 1: `Chở sách vở và bút màu lên Lũng Cú`. Xong trong menu Cột cờ Lũng Cú.
- Kết (thầy cô ở lớp học, không có tên): `Các em ơi, có vở mới! Cảm ơn bạn đã chở cả lên tận đây. Các em gửi bạn chiếc vòng tự tết này.`

**Việc 5. `Chín khúc cua`**
- Linh nhờ: `Mình đang vẽ Dốc Thẩm Mã mà thiếu đúng ánh sáng buổi sớm. Bạn ghé đó trước 8 giờ sáng thì chụp giúp mình một tấm nhé? Ngủ lại Yên Minh rồi đi sớm là kịp.`
- Bước 1: `Chụp Dốc Thẩm Mã từ 5 giờ đến trước 8 giờ sáng`. Báo nổi trong chế độ chụp ảnh. Chụp sai giờ không được tính, không có lời báo.
- Kết (Linh): `Đúng ánh sáng này rồi! Mình thấy bức tranh trong đầu luôn. Cảm ơn bạn đã dậy sớm.`

**Việc 6. `Sợi lanh dệt dở`**
- Chị Mỷ nhờ: `Chị em tôi trên Đồng Văn đang dệt dở tấm vải thì hết sợi. Mấy cuộn lanh này tôi se xong hôm qua. Bạn mang lên giúp nhé?`
- Hàng: `Cuộn sợi lanh · 6 lít · 2 kg` (balo). Có trò chằng hàng.
- Bước 1: `Mang mấy cuộn sợi lanh tới Phố cổ Đồng Văn`. Xong trong menu Phố cổ Đồng Văn.
- Kết (chị em của chị Mỷ): `Sợi đều quá, đúng tay chị Mỷ se. Vậy là tấm vải kịp xong rồi. Bạn nhận chiếc khăn này nhé.`

**Việc 7. `Bát cháo đêm phố cổ`**
- Bác Thành nhờ: `Đến Đồng Văn mà chưa ăn cháo ấu tẩu buổi tối là chưa biết phố cổ đâu. Tối nay ra quán Hoa Cương gọi một bát. Bác ngồi đó, kể cháu nghe chuyện phố ngày xưa.`
- Bước 1: `Ăn cháo ấu tẩu ở quán Hoa Cương, từ 18 giờ đến trước 23 giờ`. Mua món `Cháo ấu tẩu` trong menu quán `Hoa Cương` (km 143,2). Báo trong menu. Ăn sai giờ vẫn mất tiền mà không được tính.
- Kết (Bác Thành): `Hồi nhỏ, bác theo mẹ xuống chợ này bằng ngựa, đi từ nửa đêm. Phố khi đó chỉ có mấy ngọn đèn dầu. Bát cháo ấm thì vẫn y như vậy.`
- Dễ nhầm: có một **homestay cũng tên `Hoa Cương`** cách quán 13 m. Nút mời ghé chỉ hiện nơi gần hơn và chỉ ghi tên, nên người chơi có thể mở homestay mà tưởng là quán.

**Việc 8. `Lá cờ trên đỉnh`**
- Chú Páo nhờ: `Lên tới đây là gần cực Bắc rồi đấy! Ai lên cũng dang tay chụp một tấm dưới Cột cờ. Bạn làm một tấm đi, chú dán lên tường kỷ niệm.`
- Bước 1: `Chụp ảnh dáng dang tay ở Cột cờ Lũng Cú`. Phải chọn dáng `Dang tay` (phím 4). Báo nổi trong chế độ chụp ảnh. Sai dáng không được tính, không có lời báo.
- Kết (Chú Páo): `Tấm này gió to, nhìn thích thật! Chú dán ngay chỗ đẹp nhất.`

**Việc 9. `Lời nhắn bên sông`**
- Chị Hoa nhờ: `Anh trai tôi lái thuyền dưới sông Nho Quế, dưới đó sóng điện thoại chập chờn. Bạn qua Mã Pí Lèng thì nhắn anh ấy cuối tuần về ăn cơm nhé. Tiện thì đi một chuyến thuyền, đẹp lắm.`
- Bước 1: `Gặp người lái thuyền ở Mã Pí Lèng`. Nút nói chuyện trong menu Đèo Mã Pí Lèng. Người lái thuyền nói: `Lời nhắn của em gái tôi à? Lên thuyền đi, vừa đi vừa kể tôi nghe.`
- Bước 2: `Đi thuyền trên sông Nho Quế`. Bấm một trong hai nút thuyền ngay trong menu đó, tốn 150.000 đ và 3 giờ.
- Kết (người lái thuyền): `Em gái tôi nhắn vậy à? Cuối tuần tôi về liền. Tiền thuyền tôi gửi lại bạn, coi như cảm ơn.`

**Việc 10. `Hoàng hôn Mã Pí Lèng`**
- Cô Lan nhờ: `Cô làm bưu thiếp đã nhiều năm mà vẫn thiếu một tấm hoàng hôn ở đèo này. Cháu nán lại tới 5 giờ chiều, chụp giúp cô một tấm nhé? Mây mà mở ra thì đẹp vô cùng.`
- Bước 1: `Chụp ảnh ở Mã Pí Lèng từ 17 giờ đến trước 18 giờ`. Báo nổi trong chế độ chụp ảnh. Khung giờ chỉ 1 giờ game, tức 20 phút thật nếu chạy bình thường.
- Kết (Cô Lan): `Chính là tấm cô chờ bấy lâu! Cô làm riêng cho cháu một khung ảnh màu hoàng hôn này.`

**Việc 11. `Người trong tấm ảnh cũ`** (dài nhất, đi hết trục chính rồi sang vòng Du Già)
- Bác Quân nhờ: `Hai mươi năm trước bác chụp một cô bé đội nón lá, rồi lỡ mất địa chỉ. Tấm ảnh bác vẫn giữ đây. Cháu đi tiếp thì hỏi thăm giúp bác, bắt đầu từ Đồng Văn nhé?`
- Bước 1: `Hỏi thăm ở Phố cổ Đồng Văn`. Trong menu Phố cổ Đồng Văn. Người ở phố (không có tên) nói: `Hàng thêu trên áo này trông quen lắm. Hình như nhà ấy chuyển về Mèo Vạc rồi, bạn hỏi thử xem.`
- Bước 2: `Hỏi thăm ở Mèo Vạc`. Trong menu Mèo Vạc. Người ở chợ (không có tên) nói: `À, cô bé này tôi nhớ! Lớn lên cô ấy đi dạy học, theo đường về Du Già. Có quán nhỏ giữa đường, chủ quán quen cô ấy đấy.`
- Bước 3: `Hỏi chủ quán trên đường về Du Già`. Quán không tên, tiêu đề `Quán ăn · km 45.8` (đếm từ Mèo Vạc). Trong menu quán ăn. Chủ quán nói: `Cô giáo hay ghé đây uống trà mà! Cô dạy ở Du Già, bạn đi thêm chừng hai mươi mấy cây số nữa thôi.`
- Bước 4: `Trao tấm ảnh cho cô giáo ở Du Già`. Trong menu Du Già.
- Kết (cô giáo): `Đây là... tôi hồi bảy tuổi! Hôm đó mẹ tôi mới mua chiếc nón. Bạn giữ chiếc nón này nhé, và nhắn bác thợ ảnh là tôi cảm ơn bác nhiều lắm.`

**Việc 12. `Hạt giống tam giác mạch`** (chỉ mùa Tam giác mạch)
- Bà Dính nhờ: `Hoa năm nay đẹp, bà để dành được ít hạt giống. Túi nhỏ gửi quán bên đường, bao to gửi bà con ở Du Già. Sang năm cháu quay lại sẽ thấy hoa nở cả bên đó.`
- Hàng: `Túi hạt giống · 2 lít · 1.5 kg` (balo) và `Bao hạt giống · 1 chỗ · 15 kg` (giá sau xe). Có trò chằng hàng. Đi đôi vừa khít giới hạn 1 chỗ, 15 kg.
- Bước 1: `Giao túi hạt giống cho quán trên đường về Du Già`. Quán không tên, tiêu đề `Quán ăn · km 25.4` (đếm từ Mèo Vạc). Trong menu quán ăn. Chủ quán nói: `Hạt của bà Dính à? Tôi gieo ngay bờ rào trước quán. Bao to thì bạn chở tiếp về Du Già nhé.`
- Bước 2: `Giao bao hạt giống ở Du Già`. Trong menu Du Già.
- Kết (bà con ở Du Già, không có tên): `Hạt chắc và khô, giống tốt lắm! Sang năm hoa nở, nhớ về xem nhé. Cài tạm bông hoa này lên mũ đã.`

### Bảng 5. Mọi câu xác nhận, câu báo và lý do

**Câu hỏi xác nhận.** Trong phần dừng lại chỉ có một: `Về bằng xe khách sẽ kết thúc chuyến đi của riêng bạn. Bạn có muốn về không?` với `Huỷ` và `Về bằng xe khách` (mục 19). Mua, ngủ, đi nhanh, đi thuyền, chọn xe khách ở Mèo Vạc đều không hỏi lại. Liên quan nhưng ở màn sổ nhiệm vụ: `Bạn muốn bỏ việc này?` với `Đồng ý bỏ` và `Giữ lại`.

**Không đủ tiền.** Luôn là `Không đủ tiền.`

| Nơi | Báo khi nào | Kiểu |
|---|---|---|
| Quán ăn, homestay, tiệm sửa xe | sau khi bấm | câu ngắn ở đáy màn |
| Cây xăng | chỉ khi ví đúng 0 đ, còn ít tiền thì đổ hết số tiền còn lại | câu ngắn |
| Gọi người tiếp xăng (200.000 đ) | sau khi bấm | câu ngắn |
| Đi thuyền (150.000 đ) | trước, nút mờ | dòng nhỏ trong nút |
| Tự chèo thuyền | nút biến mất | không có chữ |
| Thẻ sự kiện | trước, nút mờ | dòng nhỏ trong nút |
| Thuê xe | sau khi bấm | dòng chữ trong bảng |

**Balo hoặc giá chở đầy.** Khi nhận việc: 4 câu ở mục 13, trạng thái (5) đến (8). Khi giã bánh dày giỏi mà balo hết chỗ: `1 bánh dày, balo hết chỗ nên bạn ăn luôn (như một phần Lương khô)` (hiện ở màn kết quả của trò). Không có trường hợp nào khác.

**Đóng cửa ban đêm.** Không có. Quán ăn lúc 02:00 vẫn bán như ban ngày.

**Câu ngắn báo thành công**

| Sau việc gì | Câu |
|---|---|
| Đổ xăng, gọi tiếp xăng | `Đã tiếp xăng!` |
| Ăn uống | `Ăn xong, lên đường thôi!` |
| Ngủ | `Chào buổi sáng!` |
| Sửa xe | `Đã sửa xe!` |
| Nghỉ chân | `Đã nghỉ chân!` |
| Đi nhanh, đi thuyền | `Đã hoàn tất!` |
| Tự chèo thuyền rồi bỏ qua trò | `Đi thuyền sông Nho Quế · Đã hoàn tất!` |
| Chọn ở thẻ sự kiện | `{lựa chọn} · Đã hoàn tất!`, ví dụ `Bật đèn đi chậm · Đã hoàn tất!` |
| Nướng ngô, bỏ qua trò | `Mua ngô nướng · Đã hoàn tất!` |
| Vá săm, bỏ qua trò | `Đã vá như thường, dùng một bộ vá săm` |
| Lùa dê, bỏ qua trò | `Dừng xe chờ dê qua · Đã hoàn tất!` |
| Nhận việc, bỏ qua trò chằng hàng | `Bạn đã nhận việc.` |
| Dệt vải, ném còn, thổi khèn, giã bánh, đánh yến, bỏ qua trò | không có câu nào |

**Câu ngắn báo không được**

| Khi nào | Câu |
|---|---|
| Bình đầy | `Bình xăng đã đầy.` |
| Đi nhanh thiếu xăng | `Không đủ xăng để đi tới điểm kế tiếp.` |
| Đi nhanh dở chừng | `Chuyến đi bị gián đoạn, hãy kiểm tra xe và thể lực.` |
| Việc không hợp lệ | `Không thể thực hiện tại đây.` |
| Dệt vải, khăn không lưu được | `Máy không lưu được khăn. Bạn hãy thử lại.` |
| Ném còn, quả còn không lưu được | `Máy không lưu được quả còn. Bạn hãy thử lại.` |
| Trò chơi không tính được | `Chưa dệt được lúc này`; `Chưa ném còn được lúc này`; `Chưa thổi khèn được lúc này`; `Chưa giã bánh được lúc này`; `Chưa đánh yến được lúc này`; `Chưa đi thuyền được lúc này`; `Chưa lùa dê được lúc này`; `Không mua được ngô lúc này`; `Không vá săm được lúc này` |
| Bấm chơi cùng quá trễ | `Lời mời không còn nữa, ván chưa bắt đầu` |

**Dòng lý do nằm yên trên màn:** 4 lý do không đi nhanh được (mục 9); `Cần {vật phẩm}` và `Không đủ tiền.` trong nút (mục 10, 17); `Xe không có lỗi cần sửa.` (mục 7). `Cần` ghép với: `Bộ vá săm`, `Bộ dụng cụ`, `Áo mưa bộ`, `Áo ấm`, `Máy ảnh`, `Sạc dự phòng`.

### Bảng 6. Độ dài chữ và số lượng lớn nhất

| Chỗ | Dài nhất (ký tự) | Ví dụ |
|---|---|---|
| Tên quán ăn | 50 | `Cong Ty Co Phan Thao Duoc Cao Nguyen - Kapl herbes` |
| Tên homestay | 35 | `Ha Giang Homestay & Jungle Trekking` |
| Tên cây xăng | 32 | `Điểm tiếp xăng bổ sung Bạch Đích` |
| Tên tiệm sửa xe | 13 | `Honda Đức Hải` |
| Tên điểm dừng | 17 | `Cổng trời Quản Bạ` |
| Số tiền | 11 | `3.000.000 đ` |
| Tên việc | 23 | `Hạt giống tam giác mạch` |
| Người nhờ | 21 | `Cô Lan, làm bưu thiếp` |
| Dòng lời nhờ khi gập | 46 | `❗ Hoàng hôn Mã Pí Lèng · Cô Lan, làm bưu thiếp` |
| Lời nhờ | 177 | việc 9, Chị Hoa |
| Câu cảm ơn | 136 | việc 11, cô giáo |
| Câu nói giữa chừng | 118 | việc 11, ở Mèo Vạc |
| Câu nhắc bước | 59 | việc 7 |
| Tên hàng | 17 | `Hai chồng sách vở` |
| Tên kỷ vật | 19 | `Khung ảnh hoàng hôn` |
| Tiêu đề sự kiện | 26 | `Trâu qua đường mùa nước đổ` |
| Lời dẫn sự kiện | 132 | sương muối |
| Tên lựa chọn | 27 | `Hỏi chủ trâu rồi dắt xe qua` |
| Lý do không nhận được việc | 64 | `Xe thiếu chỗ chằng hàng. Bạn hãy giao bớt hàng hoặc đi một mình.` |
| Lý do không đi nhanh được | 67 | `Bạn đang chở hàng nhiệm vụ. Giao hết hàng hoặc bỏ việc để đi nhanh.` |

Số lượng nhiều nhất: 3 nút giữa màn (2 nút mời ghé, 1 gọi tiếp xăng); 4 món ăn; 4 nút sửa xe; 4 nút trong thẻ sự kiện; 9 nút trong menu điểm dừng (Yên Minh); 3 lời nhờ một nơi; 3 việc giữ cùng lúc; 2 món hàng mỗi việc; 2 kỷ vật mỗi việc; 3 xe thuê; 4 đoạn phim nối nhau.

Game có bản tiếng Anh, chữ Anh thường dài hơn, nên đừng vẽ khung vừa khít chữ Việt. Số ký tự dài nhất, Việt so với Anh: tên quán 50 khi chỉ ghi tên như hiện nay, 60 nếu thêm chữ "Quán ăn" phía trước, tiếng Anh luôn kèm loại nơi là 63; tên điểm dừng 17 và 20; tiêu đề sự kiện 26 và 39; tên lựa chọn 27 và 39; lời dẫn sự kiện 132 và 151; tên việc 23 và 33; người nhờ 21 và 24; lời nhờ 177 và 200; câu cảm ơn 136 và 166; câu nói giữa chừng 118 và 134; tên hàng 17 và 22; tên kỷ vật 19 và 22.

---

## Phần 3. Những điều người thiết kế cần biết trước

1. **Hai nút mời ghé cùng ghi "Nhấn E"**, nhưng E luôn mở quán. Điểm dừng chính có người nhờ việc thì phải bấm chuột.
2. **Menu không hiện con số người chơi cần để quyết định:** còn bao nhiêu xăng, đổ đầy hết bao nhiêu, món nào tăng gì, ngủ hồi gì, đi nhanh tốn gì.
3. **Lựa chọn trong thẻ sự kiện không ghi giá và thời gian.** `Gọi thợ vá tới` trừ 150.000 đ và 45 phút, `Gọi xe cứu hộ` trừ 300.000 đ và 90 phút, người chơi chỉ biết sau khi bấm.
4. **Sửa qua thẻ sự kiện tốn hơn mà kém hơn tiệm** (lên 50% so với 100%), không có gì cho biết.
5. **Nút không mờ khi thiếu tiền**, trừ đi thuyền và thẻ sự kiện. Đổ xăng lúc gần hết tiền thì lấy sạch ví.
6. **Đi nhanh hay báo lỗi sau khi bấm** khi đi ngược chiều, chở bạn, hoặc ở Cột cờ Lũng Cú và Du Già (hai nơi này còn ghi sai nơi tới).
7. **Không có gì đóng cửa ban đêm** và không có cửa hàng mua đồ dọc đường.
8. **Hai nơi cùng tên `Hoa Cương` cách nhau 13 m**, một quán ăn (việc 7), một homestay. Bản tiếng Việt không ghi loại nơi nên không phân biệt được.
9. **98 trong 267 quán không có tên**, hiện thành `Quán ăn · km 44.8`. Ba trong bốn quán làm nhiệm vụ thuộc loại này.
10. **Việc chụp ảnh và ăn cháo sai giờ, sai dáng thì im lặng.** Không có câu nào nói vì sao không được tính.
11. **Lời cảm ơn không ghi ai nói.** Muốn vẽ chân dung thì phải tự đặt người nhận cho các việc 1, 2, 4, 6, 9, 11, 12.
12. **Hộp chọn xe khách ghi `Esc để chờ thêm` nhưng Esc không làm gì**, và nút kết thúc chuyến được chọn sẵn.
13. **Sáu sự kiện theo mùa không có hình.** Đi thuyền Nho Quế cũng không có hình hay phim.
14. **Tới nơi lần đầu, game đóng dấu hộ chiếu nhưng chỉ có tiếng**, không có hình báo.
15. **Trò theo mùa ẩn không dấu vết:** ném còn và đánh yến chỉ có mùa hoa đào, nút không hiện ở mùa khác và không nói gì.
16. **Thuê xe xong không có câu báo**, dù vừa trả từ 300.000 đến 900.000 đ.
