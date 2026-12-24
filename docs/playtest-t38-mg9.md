# Chơi thử T38 MG9: Chèo thuyền Nho Quế

Chạy `pnpm dev` trên nhánh `feat/t38-batch-c`, mở `http://localhost:5173/` (dùng cổng Vite in ra nếu khác) trong **cửa sổ ẩn danh**, bấm qua màn chuẩn bị rồi **Lên đường**. Để khỏi chạy 154 km tới Mã Pí Lèng, mở DevTools (F12) → Console, dán đoạn sau rồi Enter:

```js
const { useGameStore } = await import('/src/state/game-store.ts');
const { session } = useGameStore.getState();
const segment = session.content.network.segments.find((s) => s.stops.some((stop) => stop.id === 'ma-pi-leng'));
const stop = segment.stops.find((s) => s.id === 'ma-pi-leng');
Object.assign(session.rideState, { segmentId: segment.id, distM: stop.distM, speedMps: 0 });
session.setHudOverlay('map', true);
session.setHudOverlay('map', false);
```

1. Bấm nút điểm dừng **Đèo Mã Pí Lèng** → **Tự chèo thuyền**. Màn giới thiệu phải nói rõ giá chuyến thuyền và rằng bỏ qua vẫn đi trọn chuyến.
2. Bấm **Bắt đầu**, giữ **← →** (hoặc A/D) để đưa thuyền vào dải nước vàng giữa các cụm đá. Thuyền còn trôi thêm một chút sau khi thả tay: cảm giác "nhẹ nhàng" hay khó chịu?
3. Qua êm từ 10 trên 12 cụm đá: phải thấy "Khéo quá!" và ảnh bưu thiếp Nho Quế, ghi "Đã cất vào album". Ảnh có đáng giữ không?
4. Tiền giảm đúng 150.000đ, giờ trôi 3 tiếng, bằng chuyến thuyền thường.
5. Đóng menu, bấm **P** → album: có tấm ảnh thuyền. Tải lại trang → **Tiếp tục chuyến đi**: ảnh vẫn còn.
6. Chơi lại trong ngày: vẫn trả tiền thuyền, vẫn chơi được nhưng không có ảnh thứ hai.
7. Thử **Bỏ qua** giữa chừng: như đi thuyền bình thường, vẫn trả đủ tiền, không có ảnh.
8. Trên điện thoại thật: chơi dọc rồi xoay ngang giữa ván. Đồng hồ, cảnh và hai nút lái phải luôn thấy đủ. Cảnh có mượt không?

Tự động đã kiểm bằng Playwright (`apps/web/e2e/minigame-boat.e2e.ts`) với đồng hồ đóng băng, gồm cả lúc trình duyệt thu hồi WebGL giữa ván (không có ảnh, nhưng hôm đó còn chơi lại lấy ảnh được). Cảm ứng mới chỉ kiểm bằng giả lập Chromium; tốc độ khung hình trên máy thật chưa đo.
