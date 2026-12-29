const LENGTH = 30;

/** Chữ máy đọc của hộ chiếu: chữ hoa không dấu, chỗ trống lấp bằng dấu "<". */
function machineLine(start: string, end = ''): string {
  const plain = start
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/gi, 'D')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '<');
  return plain + end.padStart(LENGTH - plain.length, '<');
}

/** Hai dòng cuối trang thông tin của hộ chiếu thật. Chỉ để trang trí, mọi điều nó nói đã có ở trên. */
export function MachineLines({ lines }: { lines: readonly (readonly [string, string?])[] }) {
  return (
    <svg className="passport-machine" viewBox={`0 0 300 ${lines.length * 20}`} aria-hidden="true">
      {lines.map(([start, end], index) => (
        // textLength giữ dòng chữ vừa khít trang dù máy thiếu font chữ đều.
        <text key={index} x="0" y={index * 20 + 14} textLength="300">
          {machineLine(start, end)}
        </text>
      ))}
    </svg>
  );
}
