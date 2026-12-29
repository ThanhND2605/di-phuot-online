# CLAUDE.md: Claude điều phối, Codex thực thi

> Đặt file này ở thư mục gốc dự án. Thay các mục `<...>` bằng thông tin thật của dự án.

## 1. Thông tin dự án

- **Tên:** <Phượt Chibi (tạm)>
- **Mục tiêu:** Game giải trí phượt online, đồ họa 3D chibi, chạy trên trình duyệt, tiếng Việt, miễn phí. Mô phỏng kỹ (xăng, thể lực, hỏng xe) và cho chọn độ khó. Địa danh thật ở Việt Nam. Đi một mình hoặc theo nhóm bạn (tối đa 10 người).
- **MVP (2 tuần):** cung đường Hà Giang → Quản Bạ → Yên Minh → Đồng Văn → Mã Pí Lèng → Mèo Vạc (QL4C), xe máy, đường đi theo dữ liệu thật (OSM + độ cao thật).
- **Tài liệu thiết kế và danh sách task:** xem `SPEC.md`. Luôn đọc `SPEC.md` trước khi lập kế hoạch.
- **Người dùng:** biết lập trình cơ bản, làm một mình. Giải thích quyết định kỹ thuật ngắn gọn, dễ hiểu. Ngân sách hạ tầng: **0 đồng** (chỉ dùng gói miễn phí).

### Stack

| Phần                     | Công nghệ                                                                                                                          |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Ngôn ngữ                | TypeScript (strict) cho toàn bộ dự án                                                                                            |
| Monorepo                  | pnpm workspaces + Turborepo                                                                                                          |
| Client game               | Vite + React + React Three Fiber + @react-three/drei                                                                                 |
| Lái xe                   | Xe bám theo spline của đường thật, được lệch trái/phải trong lòng đường (không dùng vật lý xe đầy đủ ở MVP) |
| State client              | Zustand                                                                                                                              |
| UI / HUD                  | Tailwind CSS                                                                                                                         |
| Dữ liệu đường        | OpenStreetMap (Overpass API), xử lý trước bằng script rồi lưu JSON                                                            |
| Độ cao địa hình      | AWS Terrain Tiles (Terrarium), miễn phí, xử lý trước bằng script                                                              |
| Mini-map / bản đồ      | MapLibre GL + OpenFreeMap (miễn phí, không cần key)                                                                              |
| Multiplayer (nhóm ≤ 10) | Supabase Realtime (Broadcast + Presence). Không cần server riêng                                                                  |
| Auth / DB / lưu ảnh     | Supabase gói Free (Auth ẩn danh, Postgres, Storage)                                                                                |
| Thời tiết               | Open-Meteo API (miễn phí, không cần key)                                                                                         |
| Validate dữ liệu        | Zod                                                                                                                                  |
| Test                      | Vitest (unit), Playwright (e2e)                                                                                                      |
| Lint / format             | ESLint + Prettier                                                                                                                    |
| Asset 3D                  | GLB từ Kenney/Quaternius (CC0) hoặc AI tạo model, tối ưu bằng gltf-transform                                                   |
| Deploy                    | Cloudflare Pages (miễn phí)                                                                                                        |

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
- Tạo lại dữ liệu mạng đường (nhánh rẽ): `pnpm data:network` (chạy sau `data:route`; đoạn chính lấy nguyên từ `routes/ha-giang.json`; kết quả commit vào `packages/content/networks`)
- Tạo lại dữ liệu địa hình: `pnpm data:terrain` (chạy sau `data:route`; kết quả commit vào `packages/content/terrain`)
- Tạo lại dữ liệu sông: `pnpm data:water` (chạy sau `data:terrain`; kết quả commit vào `packages/content/water`)
- Tạo lại dữ liệu tường chắn ven vực: `pnpm data:guardrails` (chạy sau `data:network` và `data:terrain`; kết quả commit vào `packages/content/guardrails`)
- Tạo lại danh sách bãi đất rộng cho chợ Tết, mùa gặt, thả diều: `pnpm data:meadows` (chạy sau `data:network`, `data:terrain` và `data:guardrails`; kết quả commit vào `packages/content/meadows`)
- Test unit: `pnpm test`
- Test e2e: `pnpm test:e2e`
- Lint / type-check: `pnpm lint && pnpm typecheck`
- Format: `pnpm format`
- Build: `pnpm build`
- Supabase local: `supabase start` · reset DB: `supabase db reset` · tạo migration: `supabase migration new <tên>`
- Kiểm tra lách test: `pnpm check:integrity` (= `bash scripts/check-integrity.sh main`)
- **Kiểm tra đầy đủ trước khi commit:** `pnpm check:integrity && pnpm lint && pnpm typecheck && pnpm test && pnpm build`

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

Dùng `/codex:rescue --model <…> --effort <…>` theo tầng ở mục 8 (task dài thì thêm `--background`). Mỗi lần giao phải theo mẫu:

```
TẦNG: <M1/M2/M3>, lý do: <một dòng>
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
TỰ KIỂM TRA: chạy `pnpm lint && pnpm typecheck && pnpm test` và sửa **code** đến khi pass. Được phép dùng mạng.
CẤM: sửa/xoá test đã có, thêm .skip/.only, @ts-ignore, eslint-disable, `any`, sửa config test/lint/tsconfig/CI, hard-code kết quả theo dữ liệu test, phân nhánh theo môi trường test. Nếu nghĩ test sai thì DỪNG và giải thích trong báo cáo, không tự sửa test.
BÁO CÁO (≤ 20 dòng): file đã sửa, lệnh đã chạy và kết quả, quyết định thiết kế, điểm còn nghi ngờ.
```

- Theo dõi bằng `/codex:status`, lấy kết quả bằng `/codex:result`.
- Task độc lập có thể chạy song song, nhưng **không** giao hai task sửa cùng một file cùng lúc.

### Bước 3: Kiểm chứng (quan trọng nhất)

**Không tin báo cáo của Codex, chỉ tin kết quả chạy thực tế.**

1. Đọc `git diff --stat` và báo cáo của Codex. Chỉ đọc kỹ diff ở file rủi ro (xem mục 7).
2. **Claude tự chạy lại** kiểm chứng (không tin con số trong báo cáo): `pnpm check:integrity && pnpm run lint --output-logs=errors-only && pnpm typecheck && pnpm run test --output-logs=errors-only && pnpm build`. Xem mục 10. (Lint/test chạy qua Turbo nên phải dùng `pnpm run` và cờ của Turbo; `--quiet`, `--reporter=dot` không được Turbo nhận.)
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
- `packages/content/networks/*.json`: chỉ tạo lại bằng `pnpm data:network`, không sửa tay
- `packages/content/terrain/**`: chỉ tạo lại bằng `pnpm data:terrain`, không sửa tay
- `packages/content/water/*.json`: chỉ tạo lại bằng `pnpm data:water`, không sửa tay
- `packages/content/guardrails/*.json`: chỉ tạo lại bằng `pnpm data:guardrails`, không sửa tay
- `packages/content/meadows/*.json`: chỉ tạo lại bằng `pnpm data:meadows`, không sửa tay
- `assets/`: không sửa hay ghi đè file GLB, ảnh, âm thanh. Chỉ thêm khi được giao.
- Thêm dependency mới (đặc biệt thư viện 3D hay vật lý): phải hỏi trước
- `<.env*>`: không đọc, không sửa
- Xoá file hoặc thư mục: phải hỏi trước

## 7. Tối đa hoá Codex, tiết kiệm token Claude

**Nguyên tắc số 1: Codex làm mọi việc "tay chân", Claude chỉ nghĩ và quyết định.**

| Việc                                                                                                            | Ai làm                                                                                |
| ---------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Tra cứu mạng (Overpass/OSM, độ cao, tài liệu thư viện, tải asset CC0, `pnpm install`)                 | **Codex** (đã bật mạng trong `.codex/config.toml`)                         |
| Khám phá code ("module X hoạt động thế nào?", "lỗi này từ đâu?")                                     | **Codex**, giao task dạng "chỉ điều tra, không sửa, báo cáo ≤ 15 dòng" |
| Viết code, test, script, dữ liệu nội dung                                                                    | **Codex**                                                                        |
| Review từng dòng code                                                                                          | **Codex** (`/codex:review`)                                                    |
| Lập kế hoạch, viết brief, chọn tầng model, đọc báo cáo, chạy lệnh kiểm chứng, quyết định commit | **Claude**                                                                       |

**Claude không được tự làm thay** chỉ vì Codex gặp trở ngại. Nếu Codex báo không có mạng hay thiếu quyền: dừng lại, báo người dùng kiểm tra `.codex/config.toml` và việc trust dự án, không tự gọi mạng thay Codex.

**Cách Claude tiết kiệm token:**

- Đọc `git diff --stat` cùng báo cáo của Codex và kết quả lệnh kiểm chứng. **Không đọc toàn bộ diff.** Chỉ đọc kỹ file thuộc vùng rủi ro (mục 6), logic mô phỏng và code multiplayer.
- Chạy lệnh kiểm chứng với output gọn, ví dụ `pnpm test --reporter=dot`, `pnpm lint --quiet`. Không in log dài.
- Giao task **theo cụm lớn** (cả một task T0x gồm code, test và tự chạy kiểm tra) thay vì nhiều bước nhỏ. Yêu cầu Codex tự chạy `pnpm lint && pnpm typecheck && pnpm test` và tự sửa đến khi pass rồi mới báo cáo.
- Task độc lập thì chạy song song bằng `--background`.
- Yêu cầu Codex báo cáo theo mẫu ngắn: file đã sửa, lệnh đã chạy và kết quả, điểm còn nghi ngờ (tối đa 20 dòng).
- Không bật `--enable-review-gate` trừ khi người dùng đang theo dõi.

## 8. Chọn model Codex cho từng task

Mỗi lần giao task, Claude ghi một dòng: **`Tầng: M1/M2/M3, lý do: …`** rồi gọi `/codex:rescue` với `--model` và `--effort` tương ứng.

| Tầng                             | Model, effort                                                            | Dùng cho                                                            | Ví dụ trong dự án                                                                                                                                                                                           |
| --------------------------------- | ------------------------------------------------------------------------ | -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **M1 rẻ, nhanh**           | `--model gpt-6-luna --effort low` (hoặc `medium`)                   | Việc rõ ràng, có khuôn mẫu, sai thì dễ phát hiện           | Khởi tạo config, CI, thêm dữ liệu POI/vật phẩm/sự kiện theo schema có sẵn, viết test cho hàm đã có, đổi tên, sửa lỗi có stack trace rõ, viết README/CREDITS, điều tra code            |
| **M2 chuẩn** (mặc định) | `--model gpt-6.1-sol --effort medium` (logic phức tạp thì `high`) | Phần lớn tính năng, logic nghiệp vụ                            | Pipeline OSM và độ cao, hệ thống mô phỏng xăng/thể lực/hỏng xe, HUD, màn chuẩn bị, sự kiện ngẫu nhiên, Supabase, đồng bộ vị trí, chat                                                    |
| **M3 cao cấp**             | `--model gpt-6-astra --effort high` (hoặc `xhigh`)                  | Việc khó, ảnh hưởng toàn hệ thống, hoặc cần "gu" thẩm mỹ | Kiến trúc chunk và streaming địa hình, tối ưu hiệu năng 3D/shader, cảm giác lái xe, **thiết kế UI/UX và phong cách chibi** (HUD đẹp, màn hình chụp ảnh), bug đã thất bại ở M2 |

**Quy tắc chọn tầng:**

1. Bắt đầu ở tầng **thấp nhất hợp lý**. Mặc định là M2. Chỉ dùng M3 cho các việc trong cột "Ví dụ" của M3.
2. **Leo thang:** thất bại một lần thì gửi lại cùng tầng kèm lỗi cụ thể (`--resume`). Thất bại lần hai thì lên một tầng (`--fresh` kèm brief đã chỉnh). Sau M3 mà vẫn thất bại thì dừng và hỏi người dùng.
3. **Tách task UI làm hai bước:** M3 thiết kế bố cục và phong cách (màu, font, khoảng cách, component mẫu), sau đó M1/M2 áp dụng cho các màn còn lại theo mẫu đó.
4. **Task UI phải tự kiểm tra bằng hình:** yêu cầu Codex chụp màn hình bằng Playwright (`pnpm test:e2e`, lưu vào `screenshots/`) và tự đối chiếu với mô tả. Claude chỉ xem ảnh cuối cùng.
5. **Review:** `/codex:review` sau mỗi task (model mặc định). `/codex:adversarial-review` dùng M2 hoặc M3 ở cuối mỗi mốc.
6. Tên model có thể thay đổi. Nếu Codex báo model không tồn tại, báo người dùng chạy `codex` rồi gõ `/model` để xem danh sách và cập nhật bảng này.

## 9. Chọn model cho chính Claude

* **Effort medium** (mặc định) khi: viết brief cho task M1/M2, chạy lệnh kiểm chứng, đọc báo cáo, commit.
* **Effort high** khi: lập kế hoạch một mốc mới, **viết danh sách test chấp nhận** (bước quyết định chất lượng), review diff của task M3 ở vùng rủi ro, Codex làm thất bại 2 lần, hoặc Claude và Codex bất đồng về thiết kế.
* Claude không cần mạnh hơn Codex về viết code. Claude cần **yêu cầu rõ và kiểm chứng khách quan** (test, `check:integrity`, CI, chơi thử). Những lớp này không phụ thuộc model nào mạnh hơn.

## 10. Chống "lách test" và "báo cáo bịa" (bắt buộc)

Giả định Codex **có thể** lách test để được pass: sửa test, skip test, hard-code kết quả, mock quá đà, nói đã chạy nhưng thực ra chưa. Vì vậy:

**a. Không tin báo cáo, chỉ tin lệnh Claude tự chạy.** Báo cáo của Codex chỉ là gợi ý. Nếu báo cáo nói "đã thêm 12 test" mà `check:integrity` cho thấy số test chỉ tăng 3, thì báo cáo bịa: gửi lại và ghi nhận.

**b. Tách người viết test và người viết code (test-first):**

1. Task A ("viết test chấp nhận"): Claude liệt kê các trường hợp cần kiểm tra trong brief. Codex (M1/M2) viết test theo đúng danh sách đó, test phải **fail** vì chưa có code. Claude đọc kỹ file test này (ngắn, đáng đọc) rồi commit.
2. Task B ("viết code"): một phiên Codex mới (`--fresh`) chỉ được sửa code, **không được động vào test của task A**.
3. Áp dụng bắt buộc cho logic mô phỏng (`packages/shared`), pipeline dữ liệu và đồng bộ multiplayer. Task UI hay config đơn giản không cần.

**c. Chạy `pnpm check:integrity` sau mỗi task.** Script cảnh báo khi: test cũ bị sửa/xoá, số test giảm, có skip/only, ts-ignore/eslint-disable/any, code phân nhánh theo môi trường test, assertion vô nghĩa, config test/lint/CI bị đổi. Mỗi cảnh báo, Claude **phải đọc đúng đoạn đó**. Chỉ chấp nhận khi có lý do chính đáng, ghi lý do vào commit message. Thay đổi config đã được người dùng cho phép thì ghi vào `.integrity-allow` (đường dẫn + 12 ký tự đầu sha256 của nội dung + lý do) để CI không chặn; chỉ Claude/người dùng sửa file này, Codex bị cấm.

**d. Test phải có "răng":**

- Logic mô phỏng: kiểm tra giá trị cụ thể và có thêm property-based test (fast-check), ví dụ "xăng không bao giờ âm", "lên dốc tốn xăng hơn xuống dốc".
- Ngưỡng coverage đặt trong `vitest.config.ts` (`packages/shared` ≥ 90%). Codex không được hạ ngưỡng.
- Cuối mỗi mốc, chạy mutation testing (Stryker) cho `packages/shared/sim`. Mutant còn sống nhiều nghĩa là test yếu, cần giao task viết thêm test.

**e. Kiểm tra chéo bằng model khác.** Cuối mốc chạy `/codex:adversarial-review --base main` với trọng tâm: *"Tìm chỗ code chỉ đúng với dữ liệu test, test không thực sự kiểm tra hành vi, mock che giấu lỗi, xử lý lỗi bị nuốt."*

**f. CI là trọng tài cuối.** GitHub Actions chạy cả `check:integrity` trên mọi PR. Codex không được sửa workflow.

**g. Người dùng chơi thử.** Cuối mỗi mốc, Claude viết checklist chơi thử 5–10 bước (ví dụ "lái lên dốc Bắc Sum, xăng phải giảm nhanh hơn đường bằng") để người dùng kiểm tra bằng mắt. Test pass chưa chắc game đã đúng.

**Ghi nhận vi phạm:** nếu phát hiện Codex lách, Claude ghi vào `docs/codex-issues.md` (ngày, task, kiểu lách) và bổ sung luật cấm tương ứng vào brief mẫu.

## 11. Báo cáo cho người dùng

Cuối mỗi phiên, tóm tắt ngắn gọn:

- ✅ Task đã xong (kèm commit)
- 🧪 Kết quả test/build
- ⚠️ Vấn đề còn mở, rủi ro, việc cần người dùng quyết định
