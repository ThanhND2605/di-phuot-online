# Chơi thử T38 MG8: Dệt thổ cẩm

Chạy `pnpm dev` trên nhánh `feat/t38-mini-games`, mở `http://localhost:5173/` (dùng cổng Vite in ra nếu khác) trong **cửa sổ ẩn danh**: khăn và chuyến đi được ghi vào save thật của trình duyệt. Đừng thêm `?event=` hay `?km=`, vì URL debug không lưu được khăn.

Bấm qua màn chuẩn bị để bắt đầu chuyến. Để khỏi chạy 45 km, mở DevTools (F12) → Console, dán đoạn sau rồi Enter:

```js
const { useGameStore } = await import('/src/state/game-store.ts');
const { session } = useGameStore.getState();
const stop = session.route.stops.find((s) => s.id === 'cong-troi-quan-ba');
Object.assign(session.rideState, { distM: stop.distM, speedMps: 0 });
session.setHudOverlay('map', true);
session.setHudOverlay('map', false);
```

1. Bấm nút điểm dừng ở Quản Bạ → **Thử dệt thổ cẩm** → **Bắt đầu**. Đọc một lần: có hiểu ngay phải nhớ rồi lặp lại không?
2. Chơi đủ 3 lượt (3, 4, 5 hình) bằng phím **1/2/3**. Thời gian xem mẫu có vừa không? Đúng cả ba phải thấy "Khéo quá!" và được khăn chàm.
3. Bấm **Tiếp tục**, chơi lại: vẫn chơi được nhưng báo không có thêm phần thưởng.
4. Đóng menu, bấm **J** → tủ kỷ vật: khăn chàm đã được đeo sẵn. Thử **Tháo** rồi đeo lại, nhìn khăn trên nhân vật.
5. Tải lại trang, chọn **Tiếp tục chuyến đi**: khăn vẫn còn và vẫn đang đeo.
6. **Đóng hết** cửa sổ ẩn danh, mở một cửa sổ mới, bắt đầu chuyến và dán lại đoạn Console, rồi bấm **Bỏ qua** (hoặc **Esc**) giữa chừng: về lại menu điểm dừng, không có khăn.
7. Trên điện thoại (hoặc DevTools khổ 390×844, bật cảm ứng): tích **Chế độ dễ**, chạm chơi. Hình và nút có đủ to, lượt 5 hình có bị tràn không?

Tự động đã kiểm bằng Playwright (`apps/web/e2e/minigame-weave.e2e.ts`), dời xe tới điểm dừng thay vì chạy cả đoạn đường. Cảm ứng mới chỉ kiểm bằng giả lập Chromium, chưa kiểm trên máy thật.
