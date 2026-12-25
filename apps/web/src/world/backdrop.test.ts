import { InstancedMesh } from 'three';
import { describe, expect, it } from 'vitest';
import { skyLookAt } from '@phuot/shared';
import { Backdrop, cloudGeometry, karstRingGeometry } from './backdrop';
import { createSkyPaint, paintSky } from './sky-paint';

const triangles = (geometry: ReturnType<typeof karstRingGeometry>) =>
  (geometry.getIndex()?.count ?? geometry.getAttribute('position').count) / 3;

describe('karst ring', () => {
  const geometry = karstRingGeometry();
  const position = geometry.getAttribute('position');

  it('stands outside the drawn ground and inside the far plane, all around the camera', () => {
    const sectors = new Set<number>();
    for (let i = 0; i < position.count; i++) {
      const distance = Math.hypot(position.getX(i), position.getZ(i));
      expect(distance).toBeGreaterThan(1250);
      expect(Math.hypot(distance, position.getY(i))).toBeLessThan(2500);
      if (position.getY(i) > 60)
        sectors.add(Math.floor((Math.atan2(position.getZ(i), position.getX(i)) / Math.PI + 1) * 6));
    }
    expect(sectors.size).toBeGreaterThanOrEqual(12);
  });

  it('only keeps faces that the camera in the middle can see', () => {
    for (let i = 0; i < position.count; i += 3) {
      const [ax, ay, az] = [position.getX(i), position.getY(i), position.getZ(i)];
      const [ux, uy, uz] = [
        position.getX(i + 1) - ax,
        position.getY(i + 1) - ay,
        position.getZ(i + 1) - az,
      ];
      const [vx, vy, vz] = [
        position.getX(i + 2) - ax,
        position.getY(i + 2) - ay,
        position.getZ(i + 2) - az,
      ];
      const normal = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx] as const;
      expect(normal[0] * ax + normal[1] * ay + normal[2] * az).toBeLessThan(0);
    }
  });

  it('stays a cheap decoration and is the same for every player', () => {
    expect(triangles(geometry)).toBeLessThan(9000);
    expect(triangles(geometry)).toBeGreaterThan(1500);
    expect([...karstRingGeometry().getAttribute('position').array]).toEqual([...position.array]);
    expect(triangles(cloudGeometry(1))).toBeLessThan(420);
  });
});

describe('Backdrop', () => {
  it('thins its clouds with the scenery and hides behind fog and rain', () => {
    const paint = createSkyPaint();
    paintSky(paint, skyLookAt(720), 0);
    const backdrop = new Backdrop(paint);
    const clouds = () =>
      backdrop.group.children.reduce(
        (sum, child) => sum + (child instanceof InstancedMesh && child.visible ? child.count : 0),
        0,
      );
    backdrop.update(paint, 1, false);
    const full = clouds();
    backdrop.update(paint, 0.25, false);
    expect(clouds()).toBeGreaterThan(0);
    expect(clouds()).toBeLessThan(full * 0.7);
    paintSky(paint, skyLookAt(720), 1);
    backdrop.update(paint, 1, false);
    expect(clouds()).toBe(0);
    expect(backdrop.group.visible).toBe(true);
    backdrop.update(paint, 1, true);
    expect(backdrop.group.visible).toBe(false);
    backdrop.dispose();
  });
});
