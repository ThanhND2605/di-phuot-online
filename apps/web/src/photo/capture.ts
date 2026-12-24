import type { PhotoFrame } from '@phuot/shared';
import type { Camera, Scene, WebGLRenderer } from 'three';

export interface PhotoRenderer {
  gl: WebGLRenderer;
  scene: Scene;
  camera: Camera;
}

interface PhotoStyle {
  filterCss: string;
  frame: PhotoFrame;
  lines: { title: string; subtitle: string };
  attribution: string;
}

export async function renderPhoto({
  gl,
  scene,
  camera,
  ...style
}: PhotoRenderer & PhotoStyle): Promise<{ blob: Blob; width: number; height: number }> {
  // The WebGL buffer may be discarded as soon as this tick ends, so draw it right before use.
  return composePhoto(gl.domElement, style, () => gl.render(scene, camera));
}

/** Frames and captions an already drawn picture. */
export async function composePhoto(
  source: HTMLCanvasElement,
  { filterCss, frame, lines, attribution }: PhotoStyle,
  redraw?: () => void,
): Promise<{ blob: Blob; width: number; height: number }> {
  await document.fonts.ready;
  const { width, height } = source;
  if (width < 1 || height < 1 || width > 8192 || height > 8192)
    throw new RangeError('Photo drawing buffer must be between 1 and 8192 pixels');
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Photo canvas unavailable');
  ctx.save();
  if ('filter' in ctx) {
    try {
      ctx.filter = filterCss;
    } catch {
      // Older canvas implementations may expose filter without supporting assignment.
    }
  }
  redraw?.();
  ctx.drawImage(source, 0, 0);
  ctx.restore();

  const unit = Math.min(width, height);
  const margin = Math.max(1, Math.round(unit * 0.035));
  const font = getComputedStyle(document.body).fontFamily;
  const titleSize = Math.max(1, unit * 0.033);
  const smallSize = Math.max(1, unit * 0.021);
  const creditSize = Math.max(1, unit * 0.016);
  let labelX = margin * 1.5;
  let labelY = height - margin - titleSize * 2.2;
  let labelWidth = width - margin * 3;
  ctx.fillStyle = frame.paper;

  if (frame.style !== 'none') {
    const border = frame.style === 'postcard' ? Math.max(1, margin * 0.4) : margin;
    const bottom = frame.style === 'polaroid' ? height * 0.18 : margin * 3.8;
    ctx.fillRect(0, 0, width, border);
    ctx.fillRect(0, 0, border, height);
    ctx.fillRect(width - border, 0, border, height);
    ctx.fillRect(0, height - bottom, width, bottom);
    labelY = height - bottom + Math.max(smallSize, (bottom - titleSize * 2.2) / 2);
    if (frame.style === 'stamp') {
      const radius = Math.max(1, margin * 0.42);
      // Transparent circular cutouts keep the perforations visible on any background.
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      ctx.beginPath();
      for (let x = radius; x < width; x += radius * 3) {
        ctx.moveTo(x + radius, 0);
        ctx.arc(x, 0, radius, 0, Math.PI * 2);
        ctx.moveTo(x + radius, height);
        ctx.arc(x, height, radius, 0, Math.PI * 2);
      }
      for (let y = radius; y < height; y += radius * 3) {
        ctx.moveTo(radius, y);
        ctx.arc(0, y, radius, 0, Math.PI * 2);
        ctx.moveTo(width + radius, y);
        ctx.arc(width, y, radius, 0, Math.PI * 2);
      }
      ctx.fill();
      ctx.restore();
    }
    if (frame.style === 'postcard') {
      ctx.strokeStyle = frame.ink;
      ctx.lineWidth = Math.max(1, unit * 0.002);
      ctx.setLineDash([unit * 0.008, unit * 0.005]);
      ctx.strokeRect(width - margin * 3.5, margin, margin * 2.5, margin * 3);
      ctx.setLineDash([]);
    }
  } else {
    ctx.font = `600 ${titleSize}px ${font}`;
    const titleWidth = ctx.measureText(lines.title).width;
    ctx.font = `${smallSize}px ${font}`;
    const textWidth = Math.max(titleWidth, ctx.measureText(lines.subtitle).width);
    labelWidth = Math.min(labelWidth, textWidth);
    ctx.save();
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.roundRect(
      margin,
      labelY - smallSize * 0.5,
      labelWidth + margin,
      titleSize * 2.7,
      margin * 0.4,
    );
    ctx.fill();
    ctx.restore();
    labelX = margin * 1.5;
  }
  ctx.fillStyle = frame.ink;
  ctx.textBaseline = 'top';
  ctx.font = `600 ${titleSize}px ${font}`;
  ctx.fillText(lines.title, labelX, labelY, Math.max(1, labelWidth));
  ctx.font = `${smallSize}px ${font}`;
  ctx.fillText(lines.subtitle, labelX, labelY + titleSize * 1.25, Math.max(1, labelWidth));
  ctx.font = `${creditSize}px ${font}`;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  const creditY = height - margin * 0.35;
  if (frame.style === 'none') {
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    const creditWidth = Math.min(width - margin * 2, ctx.measureText(attribution).width);
    ctx.fillRect(
      width - margin - creditWidth - 4,
      creditY - creditSize - 3,
      creditWidth + 8,
      creditSize + 6,
    );
    ctx.fillStyle = frame.ink;
  }
  ctx.fillText(attribution, width - margin, creditY, Math.max(1, width - margin * 2));
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => (result ? resolve(result) : reject(new Error('PNG encoding failed'))),
      'image/png',
    );
  });
  return { blob, width, height };
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  try {
    document.body.append(anchor);
    anchor.click();
  } finally {
    anchor.remove();
    // Let the browser consume the download before releasing its source.
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
