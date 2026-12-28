import {
  BackSide,
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  Points,
  ShaderMaterial,
  SphereGeometry,
} from 'three';
import { seeded } from '../look/seeded';
import { DRAW_ORDER } from './draw-order';
import type { SkyPaint } from './sky-paint';

const STARS = 420;

/** Everything here is drawn at the far plane, so the size of the dome does not matter. */
export class SkyDome {
  readonly group = new Group();
  private readonly dome: Mesh<SphereGeometry, ShaderMaterial>;
  private readonly stars: Points<BufferGeometry, ShaderMaterial>;

  constructor(paint: SkyPaint) {
    this.dome = new Mesh(
      new SphereGeometry(10, 32, 24),
      new ShaderMaterial({
        side: BackSide,
        depthWrite: false,
        uniforms: paint,
        // At the far plane and after everything solid: only the pixels that stay sky are paid for.
        vertexShader: /* glsl */ `
          varying vec3 vDir;
          void main() {
            vDir = position;
            gl_Position = ( projectionMatrix * mat4( mat3( modelViewMatrix ) ) * vec4( position, 1.0 ) ).xyww;
          }`,
        fragmentShader: /* glsl */ `
          varying vec3 vDir;
          uniform vec3 uTop, uMid, uHorizon, uMist, uSunDir, uMoonDir;
          uniform float uNight, uCover;
          float angle( vec3 a, vec3 b ) { return degrees( acos( clamp( dot( a, b ), -1.0, 1.0 ) ) ); }
          void main() {
            vec3 dir = normalize( vDir );
            float up = degrees( asin( clamp( dir.y, -1.0, 1.0 ) ) );
            vec3 c = mix( uHorizon, uMid, smoothstep( 0.0, 8.0, up ) );
            c = mix( c, uTop, smoothstep( 5.0, 18.5, up ) );
            float clear = 1.0 - uCover;
            float day = ( 1.0 - smoothstep( 0.6, 0.95, uNight ) ) * clear;
            float sun = angle( dir, uSunDir );
            c = mix( c, vec3( 1.0, 0.87, 0.55 ), ( 0.5 * exp( -sun * sun / 40.0 ) + 0.16 * exp( -sun / 13.0 ) ) * day );
            c = mix( c, vec3( 1.0, 0.88, 0.545 ), ( 1.0 - smoothstep( 1.62, 1.70, sun ) ) * day );
            // A crescent: the moon minus a slightly shifted disc.
            float dark = smoothstep( 0.6, 0.95, uNight ) * clear;
            float moon = angle( dir, uMoonDir );
            float bite = angle( dir, normalize( uMoonDir + vec3( 0.0, 0.011, -0.016 ) ) );
            c = mix( c, vec3( 0.62, 0.7, 0.95 ), 0.2 * exp( -moon * moon / 30.0 ) * dark );
            c = mix( c, vec3( 1.0, 0.96, 0.84 ), ( 1.0 - smoothstep( 1.5, 1.6, moon ) ) * smoothstep( 1.28, 1.38, bite ) * dark );
            // The ground ends in the same mist, so its edge never shows.
            c = mix( uMist, c, smoothstep( -3.0, 1.0, up ) );
            gl_FragColor = vec4( c, 1.0 );
          }`,
      }),
    );
    this.dome.renderOrder = DRAW_ORDER.sky;

    const random = seeded(3);
    const positions: number[] = [];
    const sizes: number[] = [];
    for (let i = 0; i < STARS; i++) {
      const azimuth = random() * Math.PI * 2;
      const y = 0.08 + random() * 0.9;
      const flat = Math.sqrt(1 - Math.min(0.97, y * y));
      positions.push(Math.cos(azimuth) * flat * 600, y * 600, Math.sin(azimuth) * flat * 600);
      sizes.push(random());
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geometry.setAttribute('aSize', new Float32BufferAttribute(sizes, 1));
    this.stars = new Points(
      geometry,
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: paint,
        // At the far plane, so that every hill hides the stars behind it.
        vertexShader: /* glsl */ `
          attribute float aSize;
          varying float vShine;
          uniform float uTime, uNight, uCover;
          void main() {
            gl_Position = ( projectionMatrix * modelViewMatrix * vec4( position, 1.0 ) ).xyww;
            gl_PointSize = 1.6 + 2.6 * aSize * aSize;
            vShine = smoothstep( 0.55, 1.0, uNight ) * ( 1.0 - uCover ) * ( 0.45 + 0.55 * aSize )
              * ( 0.75 + 0.25 * sin( uTime * ( 1.0 + 2.0 * aSize ) + aSize * 40.0 ) );
          }`,
        fragmentShader: /* glsl */ `
          varying float vShine;
          void main() {
            float d = length( gl_PointCoord - 0.5 );
            gl_FragColor = vec4( 1.0, 0.97, 0.88, vShine * ( 1.0 - smoothstep( 0.3, 0.5, d ) ) );
          }`,
      }),
    );
    for (const object of [this.dome, this.stars]) object.frustumCulled = false;
    this.group.add(this.dome, this.stars);
  }

  update(paint: SkyPaint): void {
    this.stars.visible = paint.uNight.value > 0.55 && paint.uCover.value < 1;
  }

  dispose(): void {
    for (const object of [this.dome, this.stars]) {
      object.geometry.dispose();
      object.material.dispose();
    }
  }
}
