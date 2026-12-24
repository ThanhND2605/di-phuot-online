# Chơi thử T38 MG4: Thổi khèn

Chạy `pnpm dev` trên nhánh `feat/t38-batch-b`, mở `http://localhost:5173/` (dùng cổng Vite in ra nếu khác) trong **cửa sổ ẩn danh**: phần thưởng và chuyến đi được ghi vào save thật của trình duyệt. Đừng thêm `?event=` hay `?km=`, vì URL debug không lưu được phần thưởng.

Trò có ở **Phố cổ Đồng Văn** và ở **homestay** dọc đường, mọi mùa. Ở màn chuẩn bị cứ bấm qua các bước rồi **Lên đường**. Để khỏi chạy cả cung đường, mở DevTools (F12) → Console, dán đoạn sau rồi Enter:

```js
const { useGameStore } = await import('/src/state/game-store.ts');
const { session } = useGameStore.getState();
const segment = session.content.network.segments.find((s) => s.stops.some((stop) => stop.id === 'pho-co-dong-van'));
const stop = segment.stops.find((s) => s.id === 'pho-co-dong-van');
Object.assign(session.rideState, { segmentId: segment.id, distM: stop.distM, speedMps: 0 });
session.setHudOverlay('map', true);
session.setHudOverlay('map', false);
```

1. Bấm nút điểm dừng **Phố cổ Đồng Văn** → **Thử thổi khèn**. Đọc hướng dẫn một lần: có hiểu ngay là nốt rơi xuống vạch thì bấm đúng ống (4 ống, D F J K hoặc mũi tên) không? Mỗi ống có hình riêng, không chỉ khác màu?
2. Bấm **Bắt đầu** (thử cả chế độ **dễ** ở lần sau). Nốt trúng thì chữ "Trúng!" và khèn trên màn hình sáng đúng ống; bấm sớm khi chưa tới vạch thì bị tính trượt. Nghe: khèn nền nhỏ, trúng nốt thì tiếng rõ lên, trượt thì tắt.
3. Trúng từ 19 nốt trở lên: "Khéo quá!", **+10 thể lực** và **Khèn nhỏ**. So thể lực trước và sau (nếu đang đầy thì không tăng, đó là đúng). Bấm **Tiếp tục**, chơi lại: vẫn chơi được nhưng báo không có thêm phần thưởng.
4. Đóng menu, bấm **J** → tủ kỷ vật: Khèn nhỏ đã đeo sẵn trên balo. Tải lại trang → **Tiếp tục chuyến đi**: khèn vẫn còn trong tủ.
5. Đóng **hết** cửa sổ ẩn danh, mở cửa sổ mới, bắt đầu chuyến, dán lại đoạn Console, vào trò rồi bấm **Bỏ qua** (hoặc **Esc**) giữa chừng: về lại menu Đồng Văn, tiêu điểm nằm trên nút **Thử thổi khèn**, không có khèn trong tủ.
6. Thử ở homestay: dán đoạn Console dưới đây (đi tới homestay đầu tiên trong dữ liệu), nút **Thử thổi khèn** phải có trong menu homestay.

```js
const { useGameStore } = await import('/src/state/game-store.ts');
const { session } = useGameStore.getState();
const poi = session.content.haGiangPois.pois.find((p) => p.kind === 'lodging' && /homestay/i.test(p.name));
Object.assign(session.rideState, { segmentId: poi.segmentId ?? 'ha-giang', distM: poi.distM, speedMps: 0 });
session.openMenu(poi);
session.setHudOverlay('map', true);
session.setHudOverlay('map', false);
```

7. Trên điện thoại (hoặc DevTools 390×844, bật cảm ứng): tích **Chế độ dễ**, chạm 4 nút ống. Nút có đủ to, không tràn ngang, thang nhịp có đọc được không?

Tự động đã kiểm bằng Playwright (`apps/web/e2e/minigame-khen.e2e.ts`) với đồng hồ đóng băng và đọc vị trí nốt từ DOM; cảm ứng mới chỉ kiểm bằng giả lập Chromium. Cảm giác nhịp theo thời gian thực, độ to nhỏ của tiếng khèn và việc nhịp có dễ chịu không cần bạn tự thử.
