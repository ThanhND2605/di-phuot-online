# Cài đặt Supabase

1. Tạo project **Free** trên [supabase.com](https://supabase.com).
2. Bật **Anonymous sign-ins** tại **Authentication → Sign In / Providers**.
3. Mở **SQL Editor**, dán toàn bộ nội dung [migration](migrations/20261119000000_rooms.sql) và chạy một lần.
4. Lấy **Project URL** và **anon (publishable) key** tại **Project Settings → API**. Ghi vào `apps/web/.env.local` với hai tên biến `VITE_SUPABASE_URL` và `VITE_SUPABASE_ANON_KEY` tương ứng.
5. **Realtime Broadcast/Presence** không cần bật thêm.

## Chạy test DB cục bộ

Cần Docker đang chạy và Node.js/npm. Từ thư mục gốc dự án:

```sh
npx --yes supabase@latest start
npx --yes supabase@latest db reset
npx --yes supabase@latest test db
npx --yes supabase@latest stop
```

Luôn chạy lệnh `stop` khi xong, kể cả khi reset hoặc test thất bại. Không cần thêm dependency vào `package.json`.
