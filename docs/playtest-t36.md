# Chơi thử T36: Đường có sự sống

Chạy `pnpm dev` trên nhánh `feat/t36-living-road`, mở trong **cửa sổ ẩn danh**. Các bước dưới dùng địa chỉ `http://localhost:5173/` (thay cổng nếu Vite in ra cổng khác). Đoạn `?...` là tham số xem thử, gọi ngay cảnh cần xem thay vì chờ gặp ngẫu nhiên.

1. `?skipPrep=1&km=5.03&hour=8&herd=1`: đàn dê sang đường. Đi chậm lại nhìn dê, rồi bấm còi **H**: đàn dê phải đi nhanh hơn.
2. Tải lại trang đó, giữ **W** phóng thẳng vào đàn dê: dê phải nhảy tránh, không con nào bị đâm, bạn không ngã. Nhìn có tự nhiên không?
3. Tải lại lần nữa, bấm **L**: tự lái dừng trước đàn dê, hiện "Đang chờ đàn vật qua đường", dê qua hết thì tự đi tiếp.
4. `?skipPrep=1&km=5.03&hour=8&ram=truck`: đâm xe tải. Phải thấy "Va vào xe!", ngã, rồi đứng dậy ở làn bên phải; xe tải tự đi tiếp. Mức phạt có quá nặng không?
5. Đổi `truck` thành `motorbike`, rồi `coach`: cú ngã nhìn có đúng chỗ va chạm không?
6. `?skipPrep=1`: tự lái xe bằng tay khoảng 10 phút, đi giữa đường khi gặp xe ngược chiều. Xe kia phải nép vào lề một chút. **Xe nhiều quá, ít quá hay vừa? Có hay bị ngã oan không?**
7. Đi qua một thị trấn ban ngày, bấm **V** hoặc **H** gần người dân: họ vẫy lại, đôi khi chào. Lái ra lề về phía họ: họ phải bước tránh.
8. Bấm **L** và để tự lái chạy 10 phút, qua ít nhất một ngã ba: không đâm xe nào, không đứng yên quá lâu mà không báo lý do.
9. `?skipPrep=1&hour=20`: ban đêm xe bật đèn; ở cua khuất xe nháy đèn vàng trước khi tới gần. Có chói quá không?
10. Trên điện thoại thật, làm lại bước 1 và 4: có mượt không, chữ thông báo có bị nút che không?

Đã biết, chưa sửa: ở vài chỗ dữ liệu độ cao thật bị gãy (ngã ba Lũng Cú, vòng Du Già km 65,9) nên xe chạy qua bị dốc đứng; lỗi này có từ trước T36. Trên điện thoại dọc, bong bóng câu chào có thể đè lên ô khác. Tốc độ khung hình trên máy thật chưa đo.
