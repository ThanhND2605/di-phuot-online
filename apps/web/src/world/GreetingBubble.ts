import { CanvasTexture, Sprite, SpriteMaterial, SRGBColorSpace, Vector3 } from 'three';
import type { Camera } from 'three';
import type { Greeting } from '@phuot/shared';
import { t, type Locale } from '../i18n';
import { getLocale } from '../i18n/locale-store';
import { greetingKey } from './greeting-key';

const WIDTH = 512;
const HEIGHT = 208;
const BOX_HEIGHT = 168;
const FONT_PX = 52;

/** Breaks a line at spaces so that it fits; two rows hold every greeting in both languages. */
export function wrapGreeting(
  text: string,
  maxWidth: number,
  measure: (row: string) => number,
): string[] {
  const rows: string[] = [];
  for (const word of text.split(' ')) {
    const last = rows.at(-1);
    if (last !== undefined && measure(`${last} ${word}`) <= maxWidth)
      rows[rows.length - 1] = `${last} ${word}`;
    else rows.push(word);
  }
  return rows;
}

/** Keeps the text about as large on screen from a passing bike as from up close. */
export function bubbleScale(cameraDistanceM: number): number {
  return Math.max(1.6, Math.min(18, cameraDistanceM * 0.3));
}

/**
 * Where on the bubble the speaker sits (0.5 is the middle). Slides sideways so that the text of
 * somebody near the edge of a narrow phone stays on screen. Both inputs are in screen halves.
 */
export function bubbleAnchor(speakerX: number, bubbleWidth: number): number {
  const half = bubbleWidth / 2;
  const middle = Math.max(-0.96 + half, Math.min(0.96 - half, speakerX));
  return Math.max(0.08, Math.min(0.92, 0.5 + (speakerX - middle) / bubbleWidth));
}

/** The one speech bubble of the world. It lives in the scene, so the HUD always stays on top. */
export class GreetingBubble {
  readonly sprite: Sprite;
  private readonly canvas = document.createElement('canvas');
  private readonly texture: CanvasTexture;
  private readonly screen = new Vector3();
  private drawn = '';

  constructor() {
    this.canvas.width = WIDTH;
    this.canvas.height = HEIGHT;
    this.texture = new CanvasTexture(this.canvas);
    this.texture.colorSpace = SRGBColorSpace;
    this.sprite = new Sprite(
      new SpriteMaterial({
        map: this.texture,
        depthTest: false,
        depthWrite: false,
        fog: false,
        toneMapped: false,
      }),
    );
    this.sprite.center.set(0.5, 0);
    this.sprite.renderOrder = 99;
    this.sprite.visible = false;
  }

  show(greeting: Greeting, at: Vector3, camera: Camera) {
    this.draw(greeting, getLocale());
    this.sprite.position.copy(at);
    const depthM = Math.max(1, -this.screen.copy(at).applyMatrix4(camera.matrixWorldInverse).z);
    const perMetre = (camera.projectionMatrix.elements[0] ?? 1) / depthM;
    const width = Math.min(bubbleScale(depthM), 1.4 / perMetre);
    this.sprite.center.x = bubbleAnchor(this.screen.x * perMetre, width * perMetre);
    this.sprite.scale.set(width, (width * HEIGHT) / WIDTH, 1);
    this.sprite.visible = true;
  }

  hide() {
    this.sprite.visible = false;
  }

  private draw({ pool, line }: Greeting, locale: Locale) {
    const key = greetingKey(pool, line);
    if (this.drawn === `${locale}:${key}`) return;
    this.drawn = `${locale}:${key}`;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    ctx.fillStyle = '#fffaf0';
    ctx.strokeStyle = '#51443c';
    ctx.lineWidth = 6;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.roundRect(6, 6, WIDTH - 12, BOX_HEIGHT - 6, 44);
    ctx.stroke();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(232, BOX_HEIGHT - 4);
    ctx.lineTo(256, HEIGHT - 6);
    ctx.lineTo(280, BOX_HEIGHT - 4);
    ctx.stroke();
    ctx.fill();
    ctx.fillStyle = '#51443c';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    let size = FONT_PX;
    let rows: string[];
    do {
      ctx.font = `800 ${size}px Nunito, sans-serif`;
      rows = wrapGreeting(t(key, locale), WIDTH - 56, (row) => ctx.measureText(row).width);
      size -= 2;
    } while (rows.length > 2 && size > 28);
    const rowPx = size + 10;
    for (const [i, row] of rows.entries())
      ctx.fillText(row, WIDTH / 2, BOX_HEIGHT / 2 + 4 + (i - (rows.length - 1) / 2) * rowPx);
    this.texture.needsUpdate = true;
  }

  dispose() {
    this.sprite.material.dispose();
    this.texture.dispose();
  }
}
