# Chơi thử T38 MG10: Đánh yến

Chạy `pnpm dev` trên nhánh `feat/t38-batch-b`, mở `http://localhost:5173/` (dùng cổng Vite in ra nếu khác) trong **cửa sổ ẩn danh**: phần thưởng và chuyến đi được ghi vào save thật của trình duyệt. Đừng thêm `?event=` hay `?km=`, vì URL debug không lưu được phần thưởng.

Trò chỉ có ở **mùa hoa đào**, ở **Dinh thự họ Vương** và **Cột cờ Lũng Cú**. Ở màn chuẩn bị, bước 1, chọn thẻ mùa **Hoa đào** (tháng 12 mặc định là hoa cải), bấm qua các bước rồi **Lên đường**. Để khỏi chạy cả cung đường, mở DevTools (F12) → Console, dán đoạn sau rồi Enter:

```js
const { useGameStore } = await import('/src/state/game-store.ts');
const { session } = useGameStore.getState();
const segment = session.content.network.segments.find((s) => s.stops.some((stop) => stop.id === 'dinh-thu-ho-vuong'));
const stop = segment.stops.find((s) => s.id === 'dinh-thu-ho-vuong');
Object.assign(session.rideState, { segmentId: segment.id, distM: stop.distM, speedMps: 0 });
session.setHudOverlay('map', true);
session.setHudOverlay('map', false);
```

1. Bấm nút điểm dừng **Dinh thự họ Vương** → **Thử đánh yến** → **Bắt đầu**. Có hiểu ngay là quả yến bay về bên nào thì bấm bên đó (Trái/Giữa/Phải, A S D hoặc mũi tên) không?
2. Chơi: đỡ đúng bên thì chữ "Trúng!" và quả yến bay lại; đỡ sai bên hoặc sai lúc thì trượt. Chuỗi đỡ liền hiện trên màn hình ("Chuỗi … · Dài nhất …").
3. Điểm là **chuỗi đỡ liền dài nhất**, không phải tổng số trúng: đỡ 10 quả liền mới được "Khéo quá!" và danh hiệu **Cao thủ đánh yến**. Thử cố tình trượt một quả giữa ván để thấy chuỗi bị ngắt.
4. Bấm **Tiếp tục**, chơi lại: vẫn chơi được nhưng báo không có thêm danh hiệu. Tải lại trang → **Tiếp tục chuyến đi**, chơi tiếp tới cuối chuyến: danh hiệu có trong màn tổng kết ("Danh hiệu:").
5. Đóng **hết** cửa sổ ẩn danh, mở cửa sổ mới, bắt đầu chuyến, dán lại đoạn Console, bấm **Bỏ qua** (hoặc **Esc**) giữa ván: về lại menu, không có danh hiệu.
6. Chọn mùa khác (ví dụ **Hoa cải**) rồi tới Dinh thự họ Vương: không được có nút **Thử đánh yến**.
7. Trên điện thoại (hoặc DevTools 390×844, bật cảm ứng): tích **Chế độ dễ**, chạm 3 nút Trái / Giữa / Phải. Nút có đủ to, không tràn ngang?

Tự động đã kiểm bằng Playwright (`apps/web/e2e/minigame-shuttlecock.e2e.ts`) với đồng hồ đóng băng; cảm giác nhịp theo thời gian thực cần bạn tự thử. Chơi đôi xem `docs/playtest-t38-duo.md`.
