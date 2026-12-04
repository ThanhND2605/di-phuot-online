# Cài đặt Supabase

1. Tạo project **Free** trên [supabase.com](https://supabase.com).
2. Bật **Anonymous sign-ins** tại **Authentication → Sign In / Providers**.
3. Mở **SQL Editor**, dán toàn bộ nội dung [migration](migrations/20261119000000_rooms.sql) và chạy một lần.
4. Lấy **Project URL** và **anon (publishable) key** tại **Project Settings → API**. Ghi vào `apps/web/.env.local` với hai tên biến `VITE_SUPABASE_URL` và `VITE_SUPABASE_ANON_KEY` tương ứng.
5. **Realtime Broadcast/Presence** không cần bật thêm.

## Cấu hình Auth cho hộ chiếu và tài khoản (T19)

Tại **Authentication → Sign In / Providers**:

- Bật **Allow new users to sign up**, **Allow manual linking** và **Allow anonymous sign-ins**.
- Bật **Email** provider, đặt **Minimum password length** là **6** và tắt **Confirm email**.

Chưa có quên mật khẩu nên không cần cấu hình **Site URL**, **Redirect** hay **Email templates** cho T19.

## Áp dụng migration hộ chiếu lên project thật

Sau khi đã áp dụng migration phòng ở bước 3, chọn một trong hai cách:

1. Từ thư mục gốc dự án, liên kết đúng project và xem trước rồi áp dụng các migration còn thiếu:

   ```sh
   npx --yes supabase@latest link --project-ref <ref>
   npx --yes supabase@latest db push --dry-run
   npx --yes supabase@latest db push
   ```

2. Mở **SQL Editor**, dán toàn bộ nội dung [migration hộ chiếu](migrations/20261204000000_passport_stamps.sql) và **Run** một lần.

Sau khi áp dụng, kiểm tra bảng `public.passport_stamps` có **RLS** bật và đúng hai policy: `passport_stamps_select_own` (SELECT), `passport_stamps_insert_own` (INSERT).

## Chạy test DB cục bộ

Cần Docker đang chạy và Node.js/npm. Từ thư mục gốc dự án:

```sh
npx --yes supabase@latest start
npx --yes supabase@latest db reset
npx --yes supabase@latest test db
npx --yes supabase@latest stop
```

Luôn chạy lệnh `stop` khi xong, kể cả khi reset hoặc test thất bại. Không cần thêm dependency vào `package.json`.

Kỳ vọng: rooms **71** + passport **78** = **149 assertion pass**, không có assertion thất bại.

## Giới hạn đã biết

- Chưa có quên mật khẩu: quên mật khẩu đồng nghĩa mất quyền vào tài khoản.
- **Confirm email** tắt nên email không được xác minh.
- Chỉ đồng bộ dấu hộ chiếu; chuyến đi đang dở và album ảnh vẫn ở trình duyệt.
- Dấu của khách không gộp khi đăng nhập tài khoản khác.
- URL có tham số dev/preview không đóng dấu.

## Checklist chơi thử T19

Theo [Checklist chấp nhận cuối T19](../docs/passport-design.md#5-chia-task-sau-khi-duyệt):

1. Bắt đầu chuyến thật, nhận dấu xuất phát; tới cột mốc nhận dấu một lần; quay lại không tăng số dấu.
2. Tới Cột cờ Lũng Cú và Du Già đúng segment; POI dịch vụ không tạo dấu riêng.
3. Mất mạng, tới điểm dừng, reload: dấu vẫn chờ; có mạng gửi lại, không trùng.
4. Nâng cấp khách có dấu, kiểm tra user id giữ nguyên; đăng nhập trên trình duyệt khác thấy dấu đã lên server.
5. Tài khoản B không đọc/ghi dấu A; phản hồi trễ của A không xuất hiện trong hộ chiếu B.
6. Chuyến mới không mất hộ chiếu; máy khác không tự nhận save/album; URL preview không làm bẩn hộ chiếu thật.
