# Phượt Chibi

Game phượt 3D chibi miễn phí trên trình duyệt, đi theo cung Hà Giang → Mèo Vạc trên QL4C.

**Chơi online:** <link sau khi deploy>

## Cách chơi

Ở màn chuẩn bị, chọn độ khó **Thư giãn**, **Phượt thủ** hoặc **Thật**; tiếp đó thuê xe, bảo dưỡng, xếp balo và xác nhận ngân sách. Phượt thủ cân bằng các hệ thống; Thư giãn giảm áp lực xăng và hỏng xe; Thật tiêu hao cao và không có đi nhanh.

| Phím | Tác dụng |
| --- | --- |
| `W` / `↑` | Ga |
| `S` / `↓` | Phanh |
| `A` / `D` hoặc `←` / `→` | Lái lệch trong lòng đường |
| Kéo chuột hoặc `Z` / `C` | Ngắm cảnh |
| `E` | Ghé điểm dừng khi được nhắc |
| `Tab` | Mở/đóng balo |
| `P` | Mở chế độ chụp ảnh |
| Trong chế độ ảnh: `W/A/S/D`, `Q/E` | Di chuyển camera; kéo chuột để xoay |
| Trong chế độ ảnh: `1`–`4` | Đổi dáng |
| Trong chế độ ảnh: `Space` hoặc `Enter` | Chụp ảnh |
| Trong chế độ ảnh: `P` hoặc `Esc` | Thoát |
| Khi đi nhóm: `Enter` | Mở chat; khi đang gõ thì `Enter` gửi, `Esc` đóng |

Quản lý xăng, thể lực và tình trạng xe; dừng ở điểm ven đường để nghỉ, ăn, đổ xăng hoặc sửa xe. Dùng `P` để chụp ảnh, ảnh được tải về và thêm vào album chuyến đi. Chơi nhóm: tạo phòng hoặc nhập mã 6 ký tự để vào, tối đa 10 người; có chat và chức năng **Chụp chung**.

Tiến trình chuyến đi được lưu trên trình duyệt và có thể tiếp tục từ màn chuẩn bị. Dữ liệu lưu phụ thuộc trình duyệt/thiết bị đang chơi.

## Chạy dự án

Yêu cầu Node.js phiên bản trong [.node-version](.node-version) (hiện là `26.12.1`) và pnpm `9.15.0`.

```sh
pnpm install
pnpm dev
```

Để thử nhóm bằng nhiều tab trên cùng máy, mở ứng dụng với `?net=local` (ví dụ `http://localhost:5173/?net=local`). Chế độ này không cần Supabase.

Để chạy backend Supabase cục bộ, cần Supabase CLI và Docker:

```sh
supabase start
```

Thiết lập `VITE_SUPABASE_URL` và `VITE_SUPABASE_ANON_KEY` cho ứng dụng để bật chơi nhóm qua Supabase. Chỉ dùng anon/publishable key ở phía trình duyệt; xem [hướng dẫn deploy](docs/deploy.md).

### Lệnh thường dùng

- `pnpm test` — unit test
- `pnpm test:e2e` — kiểm thử trình duyệt
- `pnpm lint` — lint
- `pnpm typecheck` — kiểm tra TypeScript
- `pnpm build` — build
- `pnpm data:route` — tạo dữ liệu tuyến
- `pnpm data:terrain` — tạo dữ liệu địa hình (sau route)
- `pnpm data:water` — tạo dữ liệu sông (sau terrain)

### Cấu trúc

- `apps/web` — game trình duyệt
- `packages/shared` — logic mô phỏng, kiểu dữ liệu và schema
- `packages/content` — dữ liệu tuyến đường và nội dung
- `scripts` — công cụ xử lý dữ liệu địa lý
- `supabase` — cấu hình, migrations và kiểm thử cơ sở dữ liệu

Xem [CREDITS.md](CREDITS.md) về nguồn tài nguyên và [docs/deploy.md](docs/deploy.md) để triển khai.

© OpenStreetMap contributors
