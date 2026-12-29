import './ui.css';

interface Props {
  /** Số hiệu đường, ví dụ "QL4C". */
  road: string;
  place: string;
  km: number;
  /** Bề ngang tính bằng px; chiều cao theo tỉ lệ, dài thêm khi tên địa danh xuống dòng. */
  width?: number;
}

/** Cột cây số đầu đỏ. Tên dài thì xuống dòng chứ không thu chữ. "km" là ký hiệu, ngôn ngữ nào cũng vậy. */
export function KmStone({ road, place, km, width = 96 }: Props) {
  return (
    <span
      className="ui-km-stone"
      role="img"
      aria-label={`${road}, ${place}, ${km} km`}
      style={{ fontSize: width / 6 }}
    >
      <span className="ui-km-stone-road">
        <b>{road}</b>
      </span>
      <span className="ui-km-stone-place">
        <b>{place}</b>
      </span>
      <span className="ui-km-stone-km">
        <b>{km}</b>
        km
      </span>
    </span>
  );
}
