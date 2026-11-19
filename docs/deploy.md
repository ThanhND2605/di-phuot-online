# Triển khai Phượt Chibi

Hướng dẫn triển khai backend Supabase gói Free và frontend Cloudflare Pages từ GitHub.

## 1. Tạo Supabase project

1. Tạo project mới tại [Supabase Dashboard](https://supabase.com/dashboard). Chọn gói **Free**, đặt tên, mật khẩu database và chọn region gần Việt Nam nhất đang có sẵn.
2. Trong project, vào **Authentication → Sign In / Providers** và bật **Allow anonymous sign-ins**. Đây là tuỳ chọn cho phép game tạo phiên người dùng ẩn danh để chơi nhóm. [Tài liệu Anonymous Sign-Ins](https://supabase.com/docs/guides/auth/auth-anonymous) · [Cấu hình Auth](https://supabase.com/docs/guides/auth/general-configuration).
3. Từ thư mục gốc repo, đăng nhập CLI, liên kết project bằng project ref (có thể lấy trong URL/project settings), rồi đẩy migrations:

   ```sh
   supabase login
   supabase link --project-ref <ref>
   supabase db push
   ```

   Sau khi `link`, `db push` mặc định đẩy migrations vào project đã liên kết và hiển thị các migration sẽ áp dụng để bạn xác nhận. Thêm `--dry-run` nếu muốn xem trước. [Triển khai migrations](https://supabase.com/docs/guides/deployment/database-migrations) · [Tham chiếu `db push`](https://supabase.com/docs/reference/cli/supabase-db-push).
4. Lấy **Project URL** và **anon/publishable key** trong **Project Settings → API** (giao diện có thể ghi API Keys). Thiết lập dưới tên `VITE_SUPABASE_URL` và `VITE_SUPABASE_ANON_KEY` ở Cloudflare Pages.

> **Bảo mật:** Không đưa `service_role` hoặc secret key vào client hay biến `VITE_*`. Các biến `VITE_*` được nhúng vào mã trình duyệt; dùng anon/publishable key và bảo vệ dữ liệu bằng chính sách/RPC của dự án.

Gói Free có thể tạm dừng project sau 7 ngày không hoạt động. Realtime cũng có hạn mức theo gói; xem [giá và giới hạn Supabase](https://supabase.com/pricing) trước khi mở rộng lượng người chơi.

## 2. Tạo Cloudflare Pages từ GitHub

1. Đẩy nhánh `main` lên GitHub. Trong Cloudflare Dashboard mở **Workers & Pages → Create application → Pages → Connect to Git**. Kết nối GitHub, cấp quyền cho repo và chọn repository. [Hướng dẫn Git integration của Cloudflare](https://developers.cloudflare.com/pages/get-started/git-integration/).
2. Cấu hình build:

   - **Production branch:** `main`
   - **Framework preset:** `None` / để trống
   - **Build command:** `pnpm build`
   - **Build output directory:** `apps/web/dist`
   - **Root directory:** để trống (repo root)

3. Thêm các biến môi trường cho cả **Production** và **Preview**:

   | Tên | Giá trị |
   | --- | --- |
   | `PNPM_VERSION` | `9.15.0` |
   | `VITE_SUPABASE_URL` | Project URL của Supabase |
   | `VITE_SUPABASE_ANON_KEY` | anon/publishable key của Supabase |

   Node.js lấy từ file [.node-version](../.node-version). `turbo.json` khai báo hai biến `VITE_SUPABASE_*` cho task build để Turbo truyền chúng vào Vite.
4. Lưu cấu hình và bắt đầu deploy. Mỗi pull request/nhánh preview được build riêng và Cloudflare cung cấp URL preview. Sau khi đổi biến môi trường, khởi động deployment mới để các giá trị được đưa vào bundle.

Tên một số mục trong Dashboard có thể thay đổi theo cập nhật Cloudflare; tài liệu chính thức trên đây mô tả luồng Git integration hiện hành.

## 3. Kiểm tra sau deploy

- [ ] Mở URL production, vào màn chuẩn bị và bắt đầu chuyến một mình.
- [ ] Đi một đoạn, điều khiển xe và kiểm tra các điểm dừng.
- [ ] Kiểm tra header phản hồi từ Pages: `curl -I https://<ten-site>.pages.dev` (mong đợi `X-Content-Type-Options`, `Referrer-Policy` và `Permissions-Policy`). Quy tắc nằm trong [`apps/web/public/_headers`](../apps/web/public/_headers).
- [ ] Mở trang ở máy A, tạo phòng; ở máy B hoặc tab ẩn danh vào bằng mã phòng.
- [ ] Gửi chat và thử **Chụp chung**.
- [ ] Kiểm tra bản đồ mini tải được.
- [ ] Kiểm tra biểu tượng/trạng thái thời tiết hiện trên HUD.
- [ ] Tải lại trang sau khi đã đi một đoạn và kiểm tra xem có thể tiếp tục chuyến đã lưu.

## 4. Xử lý sự cố

- **Build lỗi phiên bản Node hoặc pnpm:** kiểm tra Node đang dùng theo `.node-version`, đặt `PNPM_VERSION=9.15.0` trong cả Production và Preview, rồi chạy deployment lại.
- **Nút “Đi nhóm” báo chưa được cấu hình:** kiểm tra hai biến `VITE_SUPABASE_URL` và `VITE_SUPABASE_ANON_KEY` có mặt trong đúng môi trường. Vì Vite nhúng biến khi build, cần chạy build/deploy mới sau khi thêm hoặc sửa biến.
- **Không đăng nhập ẩn danh được:** xác nhận đã bật **Authentication → Sign In / Providers → Allow anonymous sign-ins**, kiểm tra Project URL/key và thử lại. Anonymous sign-ins có giới hạn chống lạm dụng theo IP; kiểm tra Auth logs/rate limits nếu vẫn lỗi.
- **Không vào được phòng hoặc Realtime mất kết nối:** kiểm tra migrations đã được đẩy bằng `supabase db push`, project chưa bị tạm dừng và giới hạn Realtime của gói Free chưa bị chạm.
