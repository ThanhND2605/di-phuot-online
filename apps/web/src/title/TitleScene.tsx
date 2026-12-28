import { useMemo } from 'react';
import type { SeasonId } from '@phuot/shared';
import markup from './scene.svg?raw';
import { scenePalette, sceneStyle } from './scene-palette';
import './scene.css';

// React so prop này theo tham chiếu: object tạo mới mỗi lần render sẽ dựng lại cả tranh
// và làm mây, cờ nhảy về đầu hoạt ảnh ở mỗi nấc của thanh giờ.
const SCENE = { __html: markup };

/** Tranh nền màn mở đầu; phủ kín phần tử cha có position và bám cạnh dưới. */
export function TitleScene({ hour, seasonId }: { hour: number; seasonId: SeasonId }) {
  const style = useMemo(() => sceneStyle(scenePalette(hour, seasonId)), [hour, seasonId]);
  return (
    <div className="title-scene">
      <svg
        viewBox="0 0 1280 616"
        aria-hidden="true"
        focusable="false"
        style={style}
        dangerouslySetInnerHTML={SCENE}
      />
    </div>
  );
}
