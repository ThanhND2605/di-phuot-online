# Chơi thử T38 MG7: Ném còn

Chạy `pnpm dev` trên nhánh `feat/t38-mini-games`, mở `http://localhost:5173/` (dùng cổng Vite in ra nếu khác) trong **cửa sổ ẩn danh**: quả còn và chuyến đi được ghi vào save thật của trình duyệt. Đừng thêm `?event=` hay `?km=`, vì URL debug không lưu được quả còn.

Trò chỉ có ở **mùa hoa đào**. Ở màn chuẩn bị, bước 1, chọn thẻ mùa **Hoa đào** (tháng 12 mặc định là hoa cải), rồi bấm qua các bước và **Lên đường**. Để khỏi đi hết nhánh vòng Du Già, mở DevTools (F12) → Console, dán đoạn sau rồi Enter:

```js
const { useGameStore } = await import('/src/state/game-store.ts');
const { session } = useGameStore.getState();
const segment = session.content.network.segments.find((s) => s.stops.some((stop) => stop.id === 'du-gia'));
const stop = segment.stops.find((s) => s.id === 'du-gia');
Object.assign(session.rideState, { segmentId: segment.id, distM: stop.distM, speedMps: 0 });
session.setHudOverlay('map', true);
session.setHudOverlay('map', false);
```

1. Bấm nút điểm dừng **Du Già** → **Thử ném còn** → **Bắt đầu**. Đọc một lần: có hiểu ngay phải đưa góc về giữa, chốt, rồi ném khi lực "vừa" không?
2. Canh góc bằng **← →** (hoặc A/D, giữ phím thì góc chạy liên tục). Vùng xanh quanh cột là vùng đúng tâm, dòng chữ phải đổi thành "Góc đúng tâm" đúng lúc vạch cam vào vùng xanh. Bấm **Space** (hoặc Enter) để chốt góc.
3. Thanh lực chạy qua lại: ném (**Space**) khi vạch cam nằm trong vùng xanh, chữ báo "Lực vừa". Ném trúng cả 3 lần phải thấy "Khéo quá!" và quả còn Du Già. Ném trượt thì lần đó hiện ✗ và vẫn sang lần sau.
4. Bấm **Tiếp tục**, chơi lại: vẫn chơi được nhưng báo không có thêm phần thưởng.
5. Đóng menu, bấm **J** → tủ kỷ vật: quả còn đã được đeo sẵn trên balo. Thử **Tháo** rồi đeo lại, rồi tải lại trang → **Tiếp tục chuyến đi**: quả còn vẫn còn.
6. **Đóng hết** cửa sổ ẩn danh, mở cửa sổ mới, bắt đầu chuyến, dán lại đoạn Console, bấm **Bỏ qua** (hoặc **Esc**) giữa chừng: về lại menu Du Già, không có quả còn.
7. Chọn mùa khác (ví dụ Hoa cải) rồi tới Du Già: không được có nút **Thử ném còn**. Trên điện thoại (hoặc DevTools 390×844, bật cảm ứng): tích **Chế độ dễ**, chạm 3 nút Trái / Phải / Chốt góc↔Ném. Nút có đủ to, không tràn ngang?

Tự động đã kiểm bằng Playwright (`apps/web/e2e/minigame-throw-con.e2e.ts`) với đồng hồ đóng băng, dời xe tới điểm dừng thay vì chạy cả đoạn đường; đoạn Console trên đã chạy thử thật. Cảm ứng mới chỉ kiểm bằng giả lập Chromium, chưa kiểm trên máy thật; cảm giác ném theo thời gian thực (phản xạ) cần bạn tự thử.
