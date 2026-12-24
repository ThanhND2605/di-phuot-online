# Chơi thử T38 MG3: Chằng hàng lên xe

Chạy `pnpm dev` trên nhánh `feat/t38-mini-games`, mở `http://localhost:5173/` (dùng cổng Vite in ra nếu khác) trong **cửa sổ ẩn danh**: nhiệm vụ và thưởng xếp hàng được ghi vào save thật của trình duyệt. Đừng thêm `?event=` hay `?km=`, vì URL debug không lưu được. Bấm qua các bước chuẩn bị và **Lên đường**, rồi mở DevTools (F12) → Console, dán đoạn sau để đứng ngay ở Yên Minh:

```js
const { useGameStore } = await import('/src/state/game-store.ts');
const { session } = useGameStore.getState();
const stop = session.route.stops.find((s) => s.id === 'yen-minh');
Object.assign(session.rideState, { distM: stop.distM, speedMps: 0 });
session.setHudOverlay('map', true);
session.setHudOverlay('map', false);
```

1. Bấm nút điểm dừng **Yên Minh** → mở lời nhờ **Cuốn vở cho lớp học**. Cạnh nút **Nhận** có thêm **Tự tay chằng hàng** và một dòng nói xếp khéo được thêm 10.000 đ khi giao xong. Bấm nút chằng hàng → **Bắt đầu**. Câu hướng dẫn có nói rõ bỏ qua vẫn là nhận việc không?
2. Món đầu (hai chồng sách) nằm ở hàng trên cùng, bóng xanh nét đứt cho biết chỗ nó sẽ rơi. Dịch bằng **← →** (hoặc A/D), xoay bằng **↑** (hoặc W), đặt bằng **Space/Enter**. Thanh cân bên dưới phải nghiêng về phía nặng, chữ đổi giữa "Cân", "Hơi lệch" và "Lệch nhiều" kèm phía trái/phải. Khi vạch cam nằm trong vùng xanh giữa thanh, chữ phải là "Cân".
3. Đặt món thứ hai (hộp bút màu, nhỏ) rồi đọc màn kết quả. Xếp cân phải ra "Khéo quá!", câu "Bạn đã nhận việc..." và dòng thêm 10.000 đ. Bấm **Tiếp tục**: về lại menu Yên Minh, lời nhờ đã biến mất, **Ví tiền** chưa tăng (tiền trả khi giao xong).
4. Thử xếp sao cho một món vượt quá đỉnh giá: đặt hai chồng sách đứng, rồi dịch hộp bút màu lên đúng cột của chúng (3 + 2 ô cao hơn giá 4 ô). Ngay khi hộp bút nằm trên chồng sách, dòng "Chỗ này quá cao, món này sẽ bị bỏ lại" phải hiện và bóng xanh biến mất; dịch sang chỗ trống thì dòng đó mất. Đặt luôn: kết quả "Lần sau nhé", không có thưởng, nhưng vẫn báo đã nhận việc.
5. Bấm **J**: tiền thưởng của việc phải là 170.000 đ kèm dòng "Đã gồm 10.000 đ thưởng xếp hàng khéo". Tải lại trang → **Tiếp tục chuyến đi** → **J**: vẫn còn. Chạy tới Lũng Cú (hoặc làm nhiệm vụ ngắn hơn như Thư lên cao nguyên, giao ở Cổng trời Quản Bạ) và bấm **Nói chuyện** khi giao: ví tăng đủ tiền công cộng 10.000 đ.
6. Bắt đầu chuyến mới (cửa sổ ẩn danh mới), dán lại đoạn Console, mở trò rồi bấm **Bỏ qua** (hoặc **Esc**) giữa chừng: về lại menu, hiện "Bạn đã nhận việc.", sổ nhiệm vụ chỉ có 160.000 đ và không có dòng thưởng xếp hàng. Thử thêm nút **Nhận** thường ở một lời nhờ khác: cũng không có thưởng.
7. Trên điện thoại (hoặc DevTools 390×844, bật cảm ứng): tích **Chế độ dễ**, chạm 4 nút Trái / Phải / Xoay / Đặt. Nút có đủ to, bảng và thanh cân có nằm gọn trong màn hình, không tràn ngang?

Chuyển sang tab trình duyệt khác giữa ván rồi quay lại sau một lúc: thời gian còn lại phải giữ nguyên, không bị hết giờ ngay.

Tự động đã kiểm bằng Playwright (`apps/web/e2e/minigame-packing.e2e.ts`) với đồng hồ đóng băng, dời xe tới điểm dừng thay vì chạy cả đoạn đường; đoạn Console trên đã chạy thử thật. Cảm ứng mới chỉ kiểm bằng giả lập Chromium, chưa kiểm trên máy thật; cảm giác xếp khi bị đếm giờ 40 giây cần bạn tự thử.
