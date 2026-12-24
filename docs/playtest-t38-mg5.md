# Chơi thử T38 MG5: Giã bánh dày

Chạy `pnpm dev` trên nhánh `feat/t38-batch-b`, mở `http://localhost:5173/` (dùng cổng Vite in ra nếu khác) trong **cửa sổ ẩn danh**: phần thưởng và chuyến đi được ghi vào save thật của trình duyệt. Đừng thêm `?event=` hay `?km=`, vì URL debug không lưu được phần thưởng.

Trò có ở **Mèo Vạc** và **Du Già**, mọi mùa. Ở màn chuẩn bị cứ bấm qua các bước rồi **Lên đường**. Để khỏi chạy cả cung đường, mở DevTools (F12) → Console, dán đoạn sau rồi Enter:

```js
const { useGameStore } = await import('/src/state/game-store.ts');
const { session } = useGameStore.getState();
const segment = session.content.network.segments.find((s) => s.stops.some((stop) => stop.id === 'meo-vac'));
const stop = segment.stops.find((s) => s.id === 'meo-vac');
Object.assign(session.rideState, { segmentId: segment.id, distM: stop.distM, speedMps: 0 });
session.setHudOverlay('map', true);
session.setHudOverlay('map', false);
```

1. Bấm nút điểm dừng **Mèo Vạc** → **Thử giã bánh dày** → **Bắt đầu**. Chỉ một nút **Giã** (Space hoặc Enter): có hiểu ngay là chày xuống đúng lúc nốt chạm vạch không?
2. Giã theo nhịp: chày hạ xuống, bột dẻo và phẳng dần theo số nhịp trúng; nhịp chậm lại hay nhanh lên so với lúc đầu? (nhịp dồn dần, ván khá dài, thử cả chế độ **dễ**).
3. Trúng từ 16 nhịp: "Khéo quá!" và "1 bánh dày, đã cất vào balo ở mục Lương khô". Bấm **Tiếp tục**, chơi lại: vẫn chơi được nhưng báo không có thêm phần thưởng.
4. Đóng menu, bấm **B** mở balo: **Lương khô** tăng đúng 1 so với trước khi giã (không thấy thì xem lại số ban đầu ở màn chuẩn bị). Thử **Dùng** một gói: thể lực/no có tăng như bình thường?
5. Để thử nhánh "balo hết chỗ": ở màn chuẩn bị, nhét balo tới giới hạn rồi thắng ván khác ở **Du Già** (nơi khác, chưa nhận): phần thưởng phải báo "ăn luôn" và balo không bị quá tải.
6. Bấm **Bỏ qua** (hoặc **Esc**) giữa chừng: về lại menu, không có bánh.
7. Trên điện thoại (hoặc DevTools 390×844, bật cảm ứng): tích **Chế độ dễ**, chạm nút **Giã**. Nút có đủ to, không tràn ngang?

Tự động đã kiểm bằng Playwright (`apps/web/e2e/minigame-pound-cake.e2e.ts`) với đồng hồ đóng băng; cảm giác nhịp theo thời gian thực cần bạn tự thử. Chơi đôi xem `docs/playtest-t38-duo.md`.
