# Chơi thử T38 MG2: Vá săm

Chạy `pnpm dev` trên nhánh `feat/t38-mini-games`, vào `http://localhost:5173/?event=flat-tyre` (dùng cổng Vite in ra nếu khác). Đây là URL dev: không ghi đè save thật.

URL trên chỉ mở thẻ sự kiện, chưa làm thủng săm và chưa có bộ vá. Chờ cảnh hiện xong, mở DevTools (F12) → Console, dán đoạn sau rồi Enter. Mỗi lần tải lại phải dán lại.

```js
const { useGameStore } = await import('/src/state/game-store.ts');
const { session } = useGameStore.getState();
session.state.faults = ['flatTyre'];
session.inventory = { ...session.inventory, 'patch-kit': 2 };
session.setHudOverlay('map', true);
session.setHudOverlay('map', false);
```

1. Ở thẻ "Săm xe bị thủng", bấm **Chơi trò vá săm khéo tay** → **Bắt đầu**. Đọc một lần: có hiểu ngay phải làm gì không?
2. **Space** để nhúng săm, bấm **1/2/3** theo chỗ "Có bọt", **Space** để dán, **Space** để bắt đầu bơm, rồi **Space** khi hiện "Áp suất: vừa". Phải thấy "Khéo quá!", đồng hồ chỉ tăng 10 phút.
3. Giữ **W** khi còn màn kết quả: xe đứng yên. Bấm **Tiếp tục** rồi giữ **W**: xe chạy lại.
4. Tải lại, dán lại đoạn trên, bấm **Bỏ qua** (hoặc **Esc**) giữa chừng: vá như thường, tăng 20 phút, chỉ mất một bộ vá.
5. Tải lại, dán lại đoạn trên nhưng đổi `2` thành `0`: không có nút chơi, **Gọi thợ vá tới** và **Dắt xe tìm tiệm** vẫn bấm được.
6. Trên điện thoại (hoặc DevTools khổ 360×740, bật cảm ứng): tích **Chế độ dễ**, chạm qua các bước. Nút có đủ to, có phải cuộn không, dừng bơm có vừa tay không?

Cảm ứng mới chỉ được kiểm bằng giả lập Chromium, chưa kiểm trên máy thật.
