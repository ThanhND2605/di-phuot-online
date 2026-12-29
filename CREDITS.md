# Credits

## Dữ liệu bản đồ và địa hình

- **OpenStreetMap** — [openstreetmap.org](https://www.openstreetmap.org/), dữ liệu đường, sông và POI lấy qua Overpass rồi đóng gói trong game. Giấy phép **ODbL 1.0**. Ghi nguồn: `© OpenStreetMap contributors` (liên kết tới [trang bản quyền](https://www.openstreetmap.org/copyright)).
- **OpenFreeMap / OpenMapTiles** — [OpenFreeMap](https://openfreemap.org/) phục vụ nền bản đồ mini; dữ liệu theo schema OpenMapTiles từ OpenStreetMap. OpenFreeMap theo **MIT**; schema OpenMapTiles theo **CC BY 4.0**. Ghi nguồn trên bản đồ: `© OpenMapTiles © OpenStreetMap contributors`; OpenFreeMap đề nghị thêm `OpenFreeMap`.
- **AWS Terrain Tiles (Mapzen Terrarium)** — [AWS Open Data](https://registry.opendata.aws/terrain-tiles/), độ cao được tải và chuyển thành địa hình trong game. Theo [danh sách attribution của Tilezen](https://github.com/tilezen/joerd/blob/master/docs/attribution.md), dữ liệu ghép từ nhiều nguồn với điều kiện/giấy phép riêng; phần toàn cầu gồm SRTM và GMTED2010 (ghi công USGS), và ETOPO1 (ghi công NOAA). Ghi nguồn: `Elevation: Mapzen Terrain Tiles (AWS); SRTM và GMTED2010 courtesy of USGS; global ETOPO1: NOAA.`
- **Địa danh/POI tự viết** — nội dung do dự án tự soạn trong `packages/content`; không phải nguồn bên thứ ba.

## Thời tiết

- **Open-Meteo** — [API Forecast](https://open-meteo.com/), dự báo thời tiết lấy trực tiếp từ API. Dữ liệu API theo **CC BY 4.0**. Ghi nguồn: `Weather data by Open-Meteo.com` (liên kết tới [Open-Meteo](https://open-meteo.com/)).

## Font

- **Nunito** — [Google Fonts](https://fonts.google.com/specimen/Nunito), nạp từ Google Fonts trong `apps/web/index.html`. Giấy phép **SIL Open Font License 1.1**; xem [tệp OFL của Nunito](https://github.com/googlefonts/nunito/blob/main/OFL.txt).
- **Baloo 2** — [Google Fonts](https://fonts.google.com/specimen/Baloo+2), Ek Type; chữ tiêu đề và nút. Nạp cùng chỗ với Nunito. Giấy phép **SIL Open Font License 1.1**; xem [tệp OFL của Baloo 2](https://github.com/google/fonts/blob/main/ofl/baloo2/OFL.txt).
- **Patrick Hand** — [Google Fonts](https://fonts.google.com/specimen/Patrick+Hand), Patrick Wagesreiter; chữ viết tay trong nhật ký. Nạp cùng chỗ với Nunito. Giấy phép **SIL Open Font License 1.1**; xem [tệp OFL của Patrick Hand](https://github.com/google/fonts/blob/main/ofl/patrickhand/OFL.txt).
- Không có font bên thứ ba nào khác được phát hiện.

## Mô hình và hình ảnh

- Không tìm thấy model GLB/GLTF, texture hay ảnh game được đóng gói. Xe, nhân vật chibi, cảnh vật và địa danh được dựng bằng hình học/mã Three.js; emoji chat là ký tự văn bản. Ảnh PNG trong `apps/web/screenshots` là ảnh chụp màn hình phục vụ phát triển, không được game tải làm asset.

## Thư viện mã nguồn mở

Thư viện runtime trực tiếp trong `apps/web` và `packages/*`; giấy phép lấy từ `package.json` tương ứng trong `node_modules`.

Toàn văn giấy phép của mọi thư viện được đóng gói trong game, kể cả thư viện gián tiếp, nằm trong `third-party-notices.txt`; tệp này được sinh tự động khi build và có liên kết trong game.

| Thư viện                                                         | Dùng trong                | Giấy phép    |
| ---------------------------------------------------------------- | ------------------------- | ------------ |
| [React](https://github.com/facebook/react)                       | `apps/web`                | MIT          |
| [React DOM](https://github.com/facebook/react)                   | `apps/web`                | MIT          |
| [Three.js](https://github.com/mrdoob/three.js)                   | `apps/web`                | MIT          |
| [React Three Fiber](https://github.com/pmndrs/react-three-fiber) | `apps/web`                | MIT          |
| [Supabase JS](https://github.com/supabase/supabase-js)           | `apps/web`                | MIT          |
| [MapLibre GL JS](https://github.com/maplibre/maplibre-gl-js)     | `apps/web`                | BSD-3-Clause |
| [Zustand](https://github.com/pmndrs/zustand)                     | `apps/web`                | MIT          |
| [Zod](https://github.com/colinhacks/zod)                         | `packages/shared`         | MIT          |
| [pngjs](https://github.com/pngjs/pngjs)                          | `scripts` (xử lý dữ liệu) | MIT          |

## Âm thanh thế giới — T35 S3a

Cả 11 file dưới đây là **tự tạo** bằng tổng hợp tín hiệu trong
[`scripts/generate-world-audio.ts`](scripts/generate-world-audio.ts), không dùng sample,
không lấy từ YouTube hay bản ghi bên thứ ba. Tác giả: **Dự án Đi Phượt Online
(tổng hợp bằng Codex)**. Dự án hiến tặng từng file theo
[CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/).
URL nguồn cho từng file trong bảng trỏ về mã tạo ra file đó; không có tác giả/giấy phép
bản ghi ngoài dự án cần kế thừa.

| File / tên                                           | Tác giả                 | URL nguồn                                 | Giấy phép |
| ---------------------------------------------------- | ----------------------- | ----------------------------------------- | --------- |
| `cicada.mp3` — ve (mô phỏng)                         | Đi Phượt Online / Codex | [tự tạo](scripts/generate-world-audio.ts) | CC0-1.0   |
| `river.mp3` — nước chảy (mô phỏng)                   | Đi Phượt Online / Codex | [tự tạo](scripts/generate-world-audio.ts) | CC0-1.0   |
| `cricket.mp3` — dế (mô phỏng)                        | Đi Phượt Online / Codex | [tự tạo](scripts/generate-world-audio.ts) | CC0-1.0   |
| `rooster.mp3` — gà gáy (mô phỏng)                    | Đi Phượt Online / Codex | [tự tạo](scripts/generate-world-audio.ts) | CC0-1.0   |
| `khen.mp3` — **mô phỏng** khèn bằng âm sậy và bè nền | Đi Phượt Online / Codex | [tự tạo](scripts/generate-world-audio.ts) | CC0-1.0   |
| `crash.mp3` — va ngã xe                              | Đi Phượt Online / Codex | [tự tạo](scripts/generate-world-audio.ts) | CC0-1.0   |
| `refuel.mp3` — đổ xăng                               | Đi Phượt Online / Codex | [tự tạo](scripts/generate-world-audio.ts) | CC0-1.0   |
| `stamp.mp3` — đóng dấu                               | Đi Phượt Online / Codex | [tự tạo](scripts/generate-world-audio.ts) | CC0-1.0   |
| `quest.mp3` — hoàn thành nhiệm vụ                    | Đi Phượt Online / Codex | [tự tạo](scripts/generate-world-audio.ts) | CC0-1.0   |
| `photo.mp3` — màn trập ảnh                           | Đi Phượt Online / Codex | [tự tạo](scripts/generate-world-audio.ts) | CC0-1.0   |
| `horn.mp3` — bíp xe máy nhỏ, dịu                     | Đi Phượt Online / Codex | [tự tạo](scripts/generate-world-audio.ts) | CC0-1.0   |

Khèn là một giai điệu ngũ cung 8 giây mới tự đặt, không chép bài có sẵn,
không phải bản thu khèn Mông thật và không tuyên bố tái hiện kỹ thuật biểu diễn
truyền thống. Các tiếng thiên nhiên cũng là mô phỏng, không phải thu thực địa.

Soát nguồn ngày 2026-12-23: đã mở các trang
[Cicadas in New Zealand — Breviceps](https://freesound.org/people/Breviceps/sounds/456805/)
và [Cicada — bolkmar](https://freesound.org/people/bolkmar/sounds/427547/).
Trang ghi Creative Commons 0 nhưng tải bản gốc yêu cầu đăng nhập, nên **không dùng**,
không tải preview thay bản gốc. Chưa xác minh được bản khèn Mông thật CC0 có thể tải
không đăng nhập; dùng phương án tự tạo được cho phép trong brief. Không có âm thanh
tải về trong bộ asset này, nên không có file nguồn ngoài cần giải mã.

Asset nguồn do Vite quản lý, nằm tại
`apps/web/src/audio/files/<tên>.mp3`, import URL qua Vite để bản build có hash
trong tên `/assets/<tên>-<hash>.mp3`; file nhỏ có thể được nhúng thành data URL.
Tất cả là MP3 MPEG-1 Layer III, 44.100 Hz, mono, 64 kb/s, có metadata gapless Xing/LAME.
Đây là định dạng được Chrome, Firefox và Safari hỗ trợ; chưa kiểm thử phát trên
Safari thật. Bộ phát tải URL sau khi mở khóa AudioContext, giải mã bằng
`decodeAudioData` và lặp bằng `AudioBufferSourceNode.loop` để không có khoảng nghỉ.

Tái tạo (cần FFmpeg có `libmp3lame` và FFprobe, không thêm dependency dự án):

```sh
FFMPEG=ffmpeg FFPROBE=ffprobe node scripts/generate-world-audio.ts
# Khi asset đã tồn tại, tạo bản mới ở thư mục trống để so sánh, không ghi đè:
AUDIO_OUTPUT_DIR=/tmp/phuot-audio-new FFMPEG=ffmpeg FFPROBE=ffprobe node scripts/generate-world-audio.ts
```

Script cố định seed, crossfade vòng lặp 250 ms, chuẩn hóa gain tĩnh về khoảng
−24 LUFS và giữ true peak dưới −3 dBTP, rồi đo lại file MP3 đã mã hóa.
Với tiếng ngắn dưới 3 giây, đo LUFS trên 8 lần phát nối nhau để đủ cửa sổ đo;
file xuất vẫn chỉ chứa một lần. Độ dài dưới đây đo từ số mẫu **sau giải mã**
(FFprobe duration có thể gồm encoder delay/padding). Đỉnh là sample peak sau giải mã;
script cũng kiểm tra true peak, cỡ file, mẫu hữu hạn và biên nối ba vòng lặp.

| File        | Giây giải mã |  Byte | Đỉnh dBFS |   LUFS |
| ----------- | -----------: | ----: | --------: | -----: |
| cicada.mp3  |        8.000 | 64617 |    -14.77 | -24.48 |
| river.mp3   |        8.000 | 64617 |    -11.53 | -24.38 |
| cricket.mp3 |        8.000 | 64617 |    -12.28 | -24.44 |
| rooster.mp3 |        2.400 | 19687 |    -15.56 | -24.41 |
| khen.mp3    |        8.000 | 64617 |    -17.37 | -24.44 |
| crash.mp3   |        0.800 |  6939 |     -6.12 | -24.28 |
| refuel.mp3  |        1.600 | 13417 |    -11.30 | -24.44 |
| stamp.mp3   |        0.350 |  3386 |     -7.34 | -24.41 |
| quest.mp3   |        1.200 | 10074 |    -14.49 | -24.42 |
| photo.mp3   |        0.300 |  2968 |     -6.43 | -24.43 |
| horn.mp3    |        0.220 |  2341 |    -18.29 | -24.43 |

Tổng: **317280 byte**; từng file dưới 200000 byte, tổng dưới 1000000 byte.

Vùng rừng âm thanh neo tại rừng thông Na Khê / Yên Minh (23.167257, 105.055077),
đối chiếu [Tour Trips](https://tourtrips.org/blogs/local/rung-thong-yen-minh-ha-giang)
và [Tanitour](https://tanitour.vn/rung-thong-yen-minh-na-khe/), rồi chiếu lên mạng đường
và nội suy `points[].distM`. Chỉ dùng khu vực có mốc tọa độ này, không suy đoán
các khu rừng khác từ độ cao. Vùng dân cư lấy stop/junction của mạng đường và POI
nhà nghỉ Núi Đôi ở Tam Sơn / Quản Bạ. Bán kính các vùng là lựa chọn thiết kế
âm thanh, không phải ranh giới khảo sát; fade 500 m. Điểm kiểm tra village=0 là
trung điểm khoảng trống POI tuyến chính 59492.544091647214–79319.8 m,
tức 69406.17204582361 m; thiếu POI không chứng minh ngoài đời hoàn toàn không dân cư.
