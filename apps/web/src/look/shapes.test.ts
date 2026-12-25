import { Box3, BufferGeometry, Color, Shape, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import {
  between,
  creased,
  cylinder,
  decal,
  ellipsoid,
  lathe,
  oval,
  place,
  plate,
  roundedBox,
  Sculpt,
  torus,
  tube,
  vec,
  withFineness,
} from './shapes';

const triangles = (geometry: BufferGeometry) =>
  (geometry.index?.count ?? geometry.getAttribute('position').count) / 3;
const sizeOf = (geometry: BufferGeometry) =>
  new Box3()
    .setFromBufferAttribute(geometry.getAttribute('position') as never)
    .getSize(vec(0, 0, 0));

/** Volume from the winding of the faces: positive only when they all face outwards. */
function volume(geometry: BufferGeometry): number {
  const position = geometry.getAttribute('position');
  const at = (i: number) =>
    new Vector3().fromBufferAttribute(position, geometry.index ? geometry.index.getX(i) : i);
  let sum = 0;
  for (let i = 0; i < triangles(geometry) * 3; i += 3)
    sum += at(i).dot(at(i + 1).cross(at(i + 2))) / 6;
  return sum;
}

const square = () => {
  const shape = new Shape();
  shape.moveTo(-0.5, -0.5);
  shape.lineTo(0.5, -0.5);
  shape.lineTo(0.5, 0.5);
  shape.lineTo(-0.5, 0.5);
  return shape;
};

describe('shapes', () => {
  it('are closed bodies that face outwards', () => {
    const bodies: [BufferGeometry, number][] = [
      [ellipsoid(1, 1, 1, 32, 24), (4 / 3) * Math.PI],
      [roundedBox(1, 2, 3, 0.05, 3), 6],
      [cylinder(1, 1, 2, 48), 2 * Math.PI],
      [
        lathe(
          [
            [0, 1],
            [1, 1],
            [2, 1],
          ],
          { segments: 48 },
        ),
        2 * Math.PI,
      ],
      [
        lathe(
          [
            [2, 1],
            [1, 1],
            [0, 1],
          ],
          { segments: 48 },
        ),
        2 * Math.PI,
      ],
      [tube([vec(0, 0, 0), vec(0, 0, -4)], 0.5, { segments: 32, cap: 0.01 }), Math.PI],
      [plate(square(), 0.4, 0), 0.4],
      [torus(1, 0.2, 24, 48), 2 * Math.PI ** 2 * 0.04],
    ];
    for (const [geometry, expected] of bodies) {
      expect(volume(geometry)).toBeGreaterThan(expected * 0.96);
      expect(volume(geometry)).toBeLessThan(expected * 1.04);
    }
  });

  it('keep the requested size', () => {
    const box = sizeOf(roundedBox(0.4, 1.2, 0.2, 0.05));
    expect([box.x, box.y, box.z].map((v) => v.toFixed(4))).toEqual(['0.4000', '1.2000', '0.2000']);
    const ball = sizeOf(ellipsoid(0.5, 1, 0.25, 24, 16));
    expect(ball.y).toBeCloseTo(2, 5);
    expect(ball.x).toBeCloseTo(1, 1);
  });

  it('use fewer triangles when asked to and only then', () => {
    const build = () => triangles(tube([vec(0, 0, 0), vec(0, 1, 0), vec(1, 1, 0)], 0.1));
    const full = build();
    expect(withFineness(0.4, build)).toBeLessThan(full * 0.5);
    expect(() =>
      withFineness(0.4, () => {
        throw new Error('broken');
      }),
    ).toThrow('broken');
    expect(build()).toBe(full);
  });

  it('smooth the normals of shallow edges and keep the sharp ones', () => {
    const sides = new Set<string>();
    const box = creased(plate(square(), 1, 0), 30);
    const normal = box.getAttribute('normal');
    for (let i = 0; i < normal.count; i++)
      sides.add([normal.getX(i), normal.getY(i), normal.getZ(i)].map((v) => Math.round(v)).join());
    expect(sides.size).toBe(6);
    const pipe = creased(cylinder(1, 1, 2, 24), 30).getAttribute('normal');
    const flat = new Set(Array.from({ length: pipe.count }, (_, i) => pipe.getX(i).toFixed(3)));
    // Averaged at the seams between neighbouring sides: one direction per seam, not per side.
    expect(flat.size).toBeGreaterThan(10);
  });

  it('lay a decal on the front of a surface', () => {
    const face = decal(0.1, 0.2, oval(0.05, 0.03), (x, y) => -1 + x * x + y * y, 0.01);
    const position = face.getAttribute('position');
    const normal = face.getAttribute('normal');
    for (let i = 0; i < position.count; i++) {
      const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
      expect(z).toBeCloseTo(-1 + x * x + y * y - 0.01, 5);
      expect(normal.getZ(i)).toBeLessThan(0);
    }
  });

  it('are placed by position, turn and scale', () => {
    const post = place(cylinder(0.1, 0.1, 1).translate(0, 0.5, 0), {
      at: [1, 2, 3],
      turn: [0, 0, Math.PI / 2],
      scale: 2,
    });
    post.computeBoundingBox();
    expect(post.boundingBox!.min.x).toBeCloseTo(-1, 5);
    expect(post.boundingBox!.max.x).toBeCloseTo(1, 5);
    const beam = between(cylinder(0.1, 0.1, 1).translate(0, 0.5, 0), vec(0, 1, 0), vec(0, 1, -5));
    beam.computeBoundingBox();
    expect(beam.boundingBox!.min.z).toBeCloseTo(-1, 5);
    expect(beam.boundingBox!.max.y).toBeCloseTo(1.1, 5);
  });
});

describe('Sculpt', () => {
  it('merges shapes with their colour, glow and bones', () => {
    const sculpt = new Sculpt()
      .add(ellipsoid(1), '#ff0000')
      .onBone(3)
      .add(roundedBox(1, 1, 1), (_, y) => (y > 0 ? '#00ff00' : '#0000ff'), {
        glow: 0.5,
        weights: (_, y) =>
          y > 0
            ? [
                [2, 0.25],
                [3, 0.75],
              ]
            : [[3, 1]],
      })
      .add(roundedBox(1, 1, 1), '#ffffff');
    const plain = sculpt.build();
    expect(plain.getAttribute('skinIndex')).toBeUndefined();
    expect(triangles(plain)).toBe(sculpt.triangles);
    const geometry = sculpt.build(true);
    const [color, glow, bones, weights, position] = (
      ['color', 'glow', 'skinIndex', 'skinWeight', 'position'] as const
    ).map((name) => geometry.getAttribute(name));
    const ball = ellipsoid(1).getAttribute('position').count;
    const red = new Color('#ff0000');
    expect([color!.getX(0), color!.getY(0), color!.getZ(0)]).toEqual([red.r, red.g, red.b]);
    expect([glow!.getX(0), glow!.getX(ball)]).toEqual([0, 0.5]);
    expect(bones!.getX(0)).toBe(0);
    expect(bones!.getX(position!.count - 1)).toBe(3);
    for (let i = 0; i < weights!.count; i++)
      expect(weights!.getX(i) + weights!.getY(i) + weights!.getZ(i) + weights!.getW(i)).toBeCloseTo(
        1,
        6,
      );
    for (let i = ball; i < position!.count - 200; i++)
      if (position!.getY(i) > 0.1 && glow!.getX(i) > 0) expect(color!.getY(i)).toBe(1);
  });
});
