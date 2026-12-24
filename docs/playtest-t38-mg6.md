# Chơi thử T38 MG6: Lùa dê

Chạy `pnpm dev` trên nhánh `feat/t38-batch-c`, mở trong **cửa sổ ẩn danh** `http://localhost:5173/?event=dan-de-qua-duong` (dùng cổng Vite in ra nếu khác). Tham số này gọi ngay sự kiện "đàn dê qua đường"; bình thường nó xảy ra ngẫu nhiên dọc đường, trừ mùa nước đổ, nhiều nhất 2 lần mỗi chuyến. URL debug không lưu được chuông dê sang chuyến sau.

1. Trên thẻ sự kiện bấm **Giúp lùa dê** → **Bắt đầu**. Đọc một lần: có hiểu phải chạy ra sau lưng dê rồi mới bấm còi không?
2. Giữ **← →** (hoặc A/D) cho vệt sáng trước xe trùm lên dê, rồi bấm **Space**. Dê trong vệt sáng phải chạy qua đường.
3. Bấm còi lần nữa khi dê **đang chạy**: con đó giật mình quay lại. Bấm còi loạn xạ có thấy là cách chơi dở không?
4. Đưa 7–8 con qua đường trong 45 giây: phải thấy "Khéo quá!", thêm 15 nước uống và (lần đầu) chuông dê. Xe đi tiếp được, giờ chỉ trôi 10 phút như khi chờ dê bình thường.
5. Bấm **J** → tủ kỷ vật → **Chuông dê**: thử **Đeo** / **Tháo**, nhìn chuông trên balo.
6. Tải lại trang, lần này bấm **Bỏ qua** (hoặc **Esc**): như chọn "chờ dê qua", không mất gì thêm, không có quà.
7. Trên điện thoại thật: tích **Chế độ dễ**, giữ nút Trái / Phải bằng ngón cái, bấm còi bằng ngón kia. Cảnh 3D có mượt không, máy có nóng không?

Tự động đã kiểm bằng Playwright (`apps/web/e2e/minigame-herd.e2e.ts`) với đồng hồ đóng băng. Cảm ứng mới chỉ kiểm bằng giả lập Chromium; tốc độ khung hình trên máy thật chưa đo.
