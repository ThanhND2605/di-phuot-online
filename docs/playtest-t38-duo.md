# Chơi thử T38: chơi đôi (giã bánh dày, đánh yến)

Chạy `pnpm dev` trên nhánh `feat/t38-batch-b`. Cần **hai tab trong cùng một cửa sổ ẩn danh**, vì chế độ `?net=local` nối hai tab bằng BroadcastChannel (không cần Supabase). Mở `http://localhost:5173/?net=local` ở cả hai tab (dùng cổng Vite in ra nếu khác). Chế độ này là URL debug nên **không nên kiểm tải lại trang** trong lúc chơi đôi. Muốn thử qua mạng thật, đặt khoá Supabase trong `.env.local`, bỏ `?net=local` và dùng hai máy.

Chuẩn bị: tab A bấm **Đi nhóm**, đặt tên *Minh*, chọn mùa **Hoa đào** (để thử cả đánh yến), **Tạo phòng**. Tab B đặt tên *Lan*, nhập mã phòng, **Vào phòng**. Khi A thấy "2/10 người", bấm **Xuất phát**; cả hai qua màn chuẩn bị rồi **Lên đường**. Ở **cả hai** tab mở Console (F12) và dán đoạn sau để cùng đứng ở Mèo Vạc:

```js
const { useGameStore } = await import('/src/state/game-store.ts');
const { session } = useGameStore.getState();
const segment = session.content.network.segments.find((s) => s.stops.some((stop) => stop.id === 'meo-vac'));
const stop = segment.stops.find((s) => s.id === 'meo-vac');
Object.assign(session.rideState, { segmentId: segment.id, distM: stop.distM, speedMps: 0 });
session.setHudOverlay('map', true);
session.setHudOverlay('map', false);
```

(Đánh yến: đổi `'meo-vac'` thành `'dinh-thu-ho-vuong'`.)

1. Tab A: nút **Mèo Vạc** → **Thử giã bánh dày**. Trong màn giới thiệu phải có nút **Rủ bạn chơi đôi**. Tab B đang đứng ở Mèo Vạc nên thấy thẻ "Minh rủ bạn giã bánh dày"; tab B ở nơi khác (ví dụ Du Già) thì không thấy thẻ.
2. A bấm **Rủ bạn chơi đôi**: màn "Đang chờ bạn…", tiêu điểm nằm ở nút **Huỷ**. Bấm **Huỷ**: thẻ bên B biến mất ngay, A về màn giới thiệu. Rủ lại và để yên 30 giây: A báo "Chưa ai nhận lời" và thẻ bên B tự tắt. Rủ khi B **chưa mở menu nào** từ đầu chuyến, rồi B mới mở menu Mèo Vạc: thẻ vẫn có. Cả hai cùng mở màn giới thiệu và bấm **Rủ bạn chơi đôi** gần như cùng lúc: vào thẳng một ván chung.
3. Rủ lại, B bấm **Chơi cùng**: cả hai vào ván. Mỗi người chỉ bấm các nhịp của mình (A nhịp chẵn, B nhịp lẻ); nhịp của bạn hiện mờ kèm tên, kết quả của bạn hiện lên đúng nốt đó. Ván có đọc được không, bạn có biết khi nào tới lượt mình?
4. Cùng chơi hết ván: cả hai thấy cùng điểm ("Cùng Lan" / "Cùng Minh") và cùng phần thưởng. Bấm **Tiếp tục** ở cả hai: nút **Rủ bạn chơi đôi** lại có cho ván sau.
5. Chơi lại, nhưng giữa ván B bấm **Bỏ qua**: A thấy "Lan đã rời, từ giờ bạn chơi thay luôn phần còn lại nhé", các nhịp của Lan hết mờ và A bấm luôn cả những nhịp đó đến hết ván, vẫn thắng được. Nhịp của Lan đang ở sát vạch đúng lúc rời thì tính trượt. B về menu, tiêu điểm trên nút vào trò.
6. Đánh yến (đổi điểm đứng ở cả hai tab, mùa phải là Hoa đào): rủ và chơi như trên, lần này đổi vai (B rủ A). Điểm tính theo chuỗi đỡ liền của cả hai, nên một người trượt thì chuỗi chung bị ngắt.
7. Thu cửa sổ về 390×844 ở cả hai tab (hoặc dùng điện thoại): thẻ mời, màn chờ và ván chơi đôi có tràn ngang không, nút có đủ to không?

Tự động đã kiểm bằng Playwright (`apps/web/e2e/minigame-duo.e2e.ts`): mời, huỷ, nhận, thắng cả hai máy với bánh dày; mời trước khi bạn mở menu đầu tiên; hai người mời nhau cùng lúc; và với đánh yến, bạn rời giữa ván thì người ở lại (chủ hoặc khách) đánh thay rồi thắng. Mạng chập chờn (mất tin, bạn biến mất khỏi phòng dưới 5 giây) kiểm bằng unit test hai máy giả. Độ trễ thật qua mạng, khi hai người ở xa nhau, chưa kiểm được.
