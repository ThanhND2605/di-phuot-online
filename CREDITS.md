# Credits

## Dữ liệu bản đồ và địa hình

- **OpenStreetMap** — [openstreetmap.org](https://www.openstreetmap.org/), dữ liệu đường, sông và POI lấy qua Overpass rồi đóng gói trong game. Giấy phép **ODbL 1.0**. Ghi nguồn: `© OpenStreetMap contributors` (liên kết tới [trang bản quyền](https://www.openstreetmap.org/copyright)).
- **OpenFreeMap / OpenMapTiles** — [OpenFreeMap](https://openfreemap.org/) phục vụ nền bản đồ mini; dữ liệu theo schema OpenMapTiles từ OpenStreetMap. OpenFreeMap theo **MIT**; schema OpenMapTiles theo **CC BY 4.0**. Ghi nguồn trên bản đồ: `© OpenMapTiles © OpenStreetMap contributors`; OpenFreeMap đề nghị thêm `OpenFreeMap`.
- **AWS Terrain Tiles (Mapzen Terrarium)** — [AWS Open Data](https://registry.opendata.aws/terrain-tiles/), độ cao được tải và chuyển thành địa hình trong game. Theo [danh sách attribution của Tilezen](https://github.com/tilezen/joerd/blob/master/docs/attribution.md), dữ liệu ghép từ nhiều nguồn với điều kiện/giấy phép riêng; phần toàn cầu gồm SRTM và GMTED2010 (ghi công USGS), và ETOPO1 (ghi công NOAA). Ghi nguồn: `Elevation: Mapzen Terrain Tiles (AWS); SRTM và GMTED2010 courtesy of USGS; global ETOPO1: NOAA.`
- **Địa danh/POI tự viết** — nội dung do dự án tự soạn trong `packages/content`; không phải nguồn bên thứ ba.

## Thời tiết

- **Open-Meteo** — [API Forecast](https://open-meteo.com/), dự báo thời tiết lấy trực tiếp từ API. Dữ liệu API theo **CC BY 4.0**. Ghi nguồn: `Weather data by Open-Meteo.com` (liên kết tới [Open-Meteo](https://open-meteo.com/)).

## Font

- **Nunito** — [Google Fonts](https://fonts.google.com/specimen/Nunito), nạp từ Google Fonts trong `apps/web/index.html`. Giấy phép **SIL Open Font License 1.1**; xem [tệp OFL của Nunito](https://github.com/googlefonts/nunito/blob/main/OFL.txt). Không có font bên thứ ba nào khác được phát hiện.

## Mô hình và hình ảnh

- Không tìm thấy model GLB/GLTF, texture, ảnh game hay âm thanh được đóng gói. Xe, nhân vật chibi, cảnh vật và địa danh được dựng bằng hình học/mã Three.js; emoji chat là ký tự văn bản. Ảnh PNG trong `apps/web/screenshots` là ảnh chụp màn hình phục vụ phát triển, không được game tải làm asset.

## Thư viện mã nguồn mở

Thư viện runtime trực tiếp trong `apps/web` và `packages/*`; giấy phép lấy từ `package.json` tương ứng trong `node_modules`.

| Thư viện | Dùng trong | Giấy phép |
| --- | --- | --- |
| [React](https://github.com/facebook/react) | `apps/web` | MIT |
| [React DOM](https://github.com/facebook/react) | `apps/web` | MIT |
| [Three.js](https://github.com/mrdoob/three.js) | `apps/web` | MIT |
| [React Three Fiber](https://github.com/pmndrs/react-three-fiber) | `apps/web` | MIT |
| [Supabase JS](https://github.com/supabase/supabase-js) | `apps/web` | MIT |
| [MapLibre GL JS](https://github.com/maplibre/maplibre-gl-js) | `apps/web` | BSD-3-Clause |
| [Zustand](https://github.com/pmndrs/zustand) | `apps/web` | MIT |
| [Zod](https://github.com/colinhacks/zod) | `packages/shared` | MIT |
| [pngjs](https://github.com/pngjs/pngjs) | `scripts` (xử lý dữ liệu) | MIT |

## Ghi nguồn còn thiếu trong giao diện

- MiniMap tắt attribution mặc định (`apps/web/src/hud/MiniMap.tsx:143`) và không bổ sung credit cạnh bản đồ. Cần hiển thị credit OpenFreeMap/OpenMapTiles/OSM trên bản đồ mini; hiện HUD chỉ hiện OSM ở `apps/web/src/hud/Hud.tsx:407`.
- Terrain được dùng để dựng địa hình nhưng dòng đang lưu trong dữ liệu chỉ là `Elevation: AWS Terrain Tiles (Mapzen Terrarium)`; giao diện không hiển thị attribution các nguồn thành phần. Nên bổ sung credit theo yêu cầu Tilezen/Mapzen cạnh HUD/bản đồ (`apps/web/src/hud/Hud.tsx:407` là vị trí attribution hiện có).
- Open-Meteo yêu cầu ghi nguồn CC BY 4.0. Chưa thấy credit trong giao diện; có thể đặt cạnh khu vực thời tiết, hiện thời tiết do `apps/web/src/lib/weather.ts:8` gọi API và HUD ở `apps/web/src/hud/Hud.tsx`.
