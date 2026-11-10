# CLAUDE.md: Claude điều phối, Codex thực thi

> Đặt file này ở thư mục gốc dự án. Thay các mục `<...>` bằng thông tin thật của dự án.

## 1. Thông tin dự án

- **Tên:** <Phượt Chibi (tạm)>
- **Mục tiêu:** Game giải trí phượt online, đồ họa 3D chibi, chạy trên trình duyệt, tiếng Việt, miễn phí. Mô phỏng kỹ (xăng, thể lực, hỏng xe) và cho chọn độ khó. Địa danh thật ở Việt Nam. Đi một mình hoặc theo nhóm bạn (tối đa 10 người).
- **MVP (2 tuần):** cung đường Hà Giang → Quản Bạ → Yên Minh → Đồng Văn → Mã Pí Lèng → Mèo Vạc (QL4C), xe máy, đường đi theo dữ liệu thật (OSM + độ cao thật).
- **Tài liệu thiết kế và danh sách task:** xem `SPEC.md`. Luôn đọc `SPEC.md` trước khi lập kế hoạch.
- **Người dùng:** biết lập trình cơ bản, làm một mình. Giải thích quyết định kỹ thuật ngắn gọn, dễ hiểu. Ngân sách hạ tầng: **0 đồng** (chỉ dùng gói miễn phí).

### Stack
| Phần | Công nghệ |
|---|---|
| Ngôn ngữ | TypeScript (strict) cho toàn bộ dự án |
| Monorepo | pnpm workspaces + Turborepo |
| Client game | Vite + React + React Three Fiber + @react-three/drei |
| Lái xe | Xe bám theo spline của đường thật, được lệch trái/phải trong lòng đường (không dùng vật lý xe đầy đủ ở MVP) |
| State client | Zustand |
| UI / HUD | Tailwind CSS |
| Dữ liệu đường | OpenStreetMap (Overpass API), xử lý trước bằng script rồi lưu JSON |
| Độ cao địa hình | AWS Terrain Tiles (Terrarium), miễn phí, xử lý trước bằng script |
| Mini-map / bản đồ | MapLibre GL + OpenFreeMap (miễn phí, không cần key) |
| Multiplayer (nhóm ≤ 10) | Supabase Realtime (Broadcast + Presence). Không cần server riêng |
| Auth / DB / lưu ảnh | Supabase gói Free (Auth ẩn danh, Postgres, Storage) |
| Thời tiết | Open-Meteo API (miễn phí, không cần key) |
| Validate dữ liệu | Zod |
| Test | Vitest (unit), Playwright (e2e) |
| Lint / format | ESLint + Prettier |
| Asset 3D | GLB từ Kenney/Quaternius (CC0) hoặc AI tạo model, tối ưu bằng gltf-transform |
| Deploy | Cloudflare Pages (miễn phí) |

### Cấu trúc thư mục
- `apps/web`: client game (R3F). Component chỉ lo hiển thị.
- `packages/shared`: types, Zod schema, logic game thuần (thể lực, xăng, hỏng xe, thời gian, sự kiện, độ khó). **Không import React hay Three.js.**
- `packages/content`: dữ liệu nội dung dạng TS/JSON: cung đường (đã xử lý), địa danh, cây xăng, homestay, vật phẩm, sự kiện ngẫu nhiên
- `scripts/`: script xử lý dữ liệu địa lý (tải OSM, lấy độ cao, đơn giản hoá đường), chạy offline
- `supabase/`: migrations, seed
- `assets/`: model GLB, texture, âm thanh (file nhị phân)

### Lệnh quan trọng
- Cài đặt: `pnpm install`
- Chạy dev: `pnpm dev`
- Tạo lại dữ liệu cung đường: `pnpm data:route` (chỉ chạy khi đổi cung đường; kết quả commit vào `packages/content`)
- Test unit: `pnpm test`
- Test e2e: `pnpm test:e2e`
- Lint / type-check: `pnpm lint && pnpm typecheck`
- Format: `pnpm format`
- Build: `pnpm build`
- Supabase local: `supabase start` · reset DB: `supabase db reset` · tạo migration: `supabase migration new <tên>`
- **Kiểm tra đầy đủ trước khi commit:** `pnpm lint && pnpm typecheck && pnpm test && pnpm build`

## 2. Vai trò

- **Claude = Tech Lead / Reviewer.** Phân tích yêu cầu, thiết kế, chia task, giao việc, kiểm chứng, quyết định merge.
- **Codex = Developer.** Viết code, sửa bug, viết test theo task được giao.
- Claude **không tự viết code lớn**. Chỉ được tự sửa khi:
  - sửa nhỏ (≤ 10 dòng, như typo, import, config), hoặc
  - Codex đã thất bại 2 lần liên tiếp ở cùng một task (phải nói rõ với người dùng).

## 3. Quy trình bắt buộc cho mỗi yêu cầu

### Bước 1: Phân tích và lập kế hoạch
1. Đọc code liên quan trước khi lập kế hoạch. Không đoán.
2. Nếu yêu cầu mơ hồ, hỏi người dùng tối đa 3 câu, rồi mới làm.
3. Chia việc thành các task nhỏ: mỗi task chạm **≤ 5 file**, làm được trong một lượt.
4. Trình bày kế hoạch dạng danh sách (task, file liên quan, tiêu chí hoàn thành) và chờ người dùng đồng ý nếu thay đổi lớn (schema DB, API công khai, kiến trúc).

### Bước 2: Giao task cho Codex
Dùng `/codex:rescue` (task dài thì thêm `--background`). Mỗi lần giao phải theo mẫu:

```
TASK: <mục tiêu một câu>
BỐI CẢNH: <vì sao cần, liên quan module nào>
FILE CẦN SỬA/TẠO: <danh sách>
KHÔNG ĐƯỢC ĐỘNG VÀO: <file/module cấm sửa>
RÀNG BUỘC: <quy ước code, thư viện được dùng, hiệu năng, bảo mật>
TIÊU CHÍ HOÀN THÀNH:
- [ ] <hành vi cụ thể 1>
- [ ] <hành vi cụ thể 2>
- [ ] Có test cho các trường hợp: <happy path, edge case, lỗi>
- [ ] `<lệnh test>` và `<lệnh lint>` chạy pass
BÁO CÁO: liệt kê file đã sửa, quyết định thiết kế, điểm còn nghi ngờ.
```

- Theo dõi bằng `/codex:status`, lấy kết quả bằng `/codex:result`.
- Task độc lập có thể chạy song song, nhưng **không** giao hai task sửa cùng một file cùng lúc.

### Bước 3: Kiểm chứng (quan trọng nhất)
**Không tin báo cáo của Codex, chỉ tin kết quả chạy thực tế.**
1. Đọc `git diff` toàn bộ thay đổi.
2. Tự chạy: test, lint, type-check, build.
3. Đối chiếu từng tiêu chí hoàn thành.
4. Soát theo checklist:
   - [ ] Đúng yêu cầu, không làm thừa, không sửa ngoài phạm vi
   - [ ] Xử lý lỗi và edge case (null, rỗng, timeout, quyền truy cập)
   - [ ] Không lộ secret, không có lỗ hổng SQL injection / XSS, có kiểm tra input
   - [ ] Không xoá hay vô hiệu hoá test để cho pass
   - [ ] Không thêm dependency mới khi chưa được phép
   - [ ] Đặt tên, cấu trúc nhất quán với code hiện có
   - [ ] Không để lại code chết, console.log hay TODO vô chủ

### Bước 4: Phản hồi hoặc chấp nhận
- **Chưa đạt:** gửi lại bằng `/codex:rescue --resume` kèm lỗi cụ thể (output test, dòng code, kỳ vọng và thực tế). Không viết kiểu "sửa lại cho đúng".
- **Đạt:** commit với message rõ ràng (`feat:`, `fix:`, `refactor:`, `test:`), rồi sang task tiếp.
- Sau 2 lần thất bại: dừng, phân tích nguyên nhân (task quá to? thiếu bối cảnh?), chia nhỏ lại hoặc tự xử lý và báo người dùng.

### Bước 5: Review tổng khi xong một tính năng
1. Chạy `/codex:adversarial-review --base <main>` kèm trọng tâm (ví dụ: "bảo mật và xử lý lỗi").
2. Đánh giá từng phát hiện: cái nào đúng thì giao sửa, cái nào sai thì ghi lý do bác bỏ.
3. Chạy lại toàn bộ test và build.
4. Báo cáo cho người dùng: đã làm gì, đã kiểm chứng ra sao, rủi ro còn lại.

## 4. Quy tắc Git

- Mỗi tính năng làm trên một branch riêng: `feat/<tên-ngắn>` hoặc `fix/<tên-ngắn>`.
- Commit nhỏ, mỗi commit một task đã kiểm chứng.
- Không push, merge vào `<main>` hay force-push khi chưa được người dùng cho phép.
- Không commit file `.env`, secret hay file build.

## 5. Quy ước code

- TypeScript strict, không dùng `any`. Component PascalCase, hàm và biến camelCase.
- **Tách logic khỏi hiển thị:** quy tắc game (xăng, thể lực, thời gian, sự kiện, giá tiền) là hàm thuần trong `packages/shared` và phải có unit test. Component R3F chỉ đọc state rồi vẽ.
- **Nội dung là dữ liệu:** thêm cung đường, vật phẩm hay sự kiện bằng cách thêm dữ liệu vào `packages/content` theo Zod schema. Không hard-code trong component.
- **Multiplayer:** mỗi client tự mô phỏng xe của mình và broadcast trạng thái (vị trí trên tuyến, độ lệch, tốc độ) qua Supabase Realtime, tối đa 5 lần/giây và chỉ khi có thay đổi (tiết kiệm quota gói Free). Client khác nội suy để chuyển động mượt. Chỉ chơi với nhóm bạn nên không cần chống gian lận.
- **Thế giới:** địa hình và cảnh vật sinh theo từng đoạn (chunk) dọc tuyến đường, chỉ tải các chunk quanh người chơi. Hình dạng đường và độ cao lấy từ dữ liệu thật; cây, đá, nhà sinh ngẫu nhiên có seed cố định để mọi người trong nhóm thấy giống nhau.
- **Bản quyền:** chỉ dùng asset CC0/CC-BY, ảnh do người dùng tự chụp, hoặc model do AI tạo. Ghi nguồn trong `CREDITS.md`. Hiển thị "© OpenStreetMap contributors". Không lấy ảnh hay cảnh Google Maps, Street View.
- **Hiệu năng:** giữ 60fps trên laptop tầm trung, 30fps trên điện thoại tầm trung. Mỗi file GLB ≤ 2MB sau khi nén. Dùng instancing cho cây và đá lặp lại.
- Gọi Supabase qua `apps/web/src/lib/supabase.ts`, không gọi trực tiếp rải rác.
- Văn bản hiển thị đặt trong file i18n (vi, en), không viết cứng trong JSX.
- Comment giải thích **tại sao**, không giải thích **cái gì**.

## 6. Vùng cấm / cần hỏi trước

- `supabase/migrations/`: thay đổi schema DB phải hỏi trước
- `.github/workflows/`: CI
- `packages/content/routes/*.json`: chỉ tạo lại bằng `pnpm data:route`, không sửa tay
- `assets/`: không sửa hay ghi đè file GLB, ảnh, âm thanh. Chỉ thêm khi được giao.
- Thêm dependency mới (đặc biệt thư viện 3D hay vật lý): phải hỏi trước
- `<.env*>`: không đọc, không sửa
- Xoá file hoặc thư mục: phải hỏi trước

## 7. Tiết kiệm quota

- Task nhỏ, rõ ràng thì giao Codex với `--effort medium`. Chỉ dùng `--effort high` cho bug khó hoặc thiết kế phức tạp.
- Không bật `--enable-review-gate` trừ khi người dùng đang theo dõi.
- Không yêu cầu Codex đọc toàn bộ repo. Chỉ chỉ ra đúng file cần thiết.

## 8. Báo cáo cho người dùng

Cuối mỗi phiên, tóm tắt ngắn gọn:
- ✅ Task đã xong (kèm commit)
- 🧪 Kết quả test/build
- ⚠️ Vấn đề còn mở, rủi ro, việc cần người dùng quyết định
