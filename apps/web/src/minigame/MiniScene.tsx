import {
  Component,
  useEffect,
  useImperativeHandle,
  useRef,
  type ReactNode,
  type RefObject,
} from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import type { Camera, Group, Scene, WebGLRenderer } from 'three';
import { t } from '../i18n';

/** Cảnh 3D của một trò: chỉ đọc bảng chơi rồi vẽ, không giữ luật nào. */
export interface MiniSceneModel<Frame> {
  readonly group: Group;
  /** Nền trời, sương: gọi một lần khi cảnh được gắn vào. */
  prepare(scene: Scene): void;
  update(frame: Frame, camera: Camera, dtS: number): void;
  /** Khung hình đẹp cho ảnh kỷ niệm; trò không chụp ảnh thì bỏ trống. */
  photo?(gl: WebGLRenderer, scene: Scene): HTMLCanvasElement;
  dispose(): void;
}

export interface MiniSceneHandle {
  /** Không có ảnh khi cảnh chưa dựng xong hoặc trình duyệt đã thu hồi WebGL. */
  snapshot(): HTMLCanvasElement | undefined;
}

interface Props<Frame> {
  create(): MiniSceneModel<Frame>;
  frame: Frame;
  handle?: RefObject<MiniSceneHandle | null>;
}

function Stage<Frame>({ create, frame, handle }: Props<Frame>) {
  const { gl, scene } = useThree();
  const model = useRef<MiniSceneModel<Frame>>(undefined);
  const latest = useRef(frame);
  useEffect(() => {
    latest.current = frame;
  }, [frame]);
  // Dựng đúng một lần cho cả ván: `create` phải giữ nguyên danh tính.
  useEffect(() => {
    const built = create();
    model.current = built;
    built.prepare(scene);
    scene.add(built.group);
    return () => {
      model.current = undefined;
      scene.remove(built.group);
      built.dispose();
    };
  }, [create, scene]);
  useImperativeHandle(
    handle,
    () => ({
      snapshot() {
        // Mất WebGL thì three vẽ ra khung trống mà không báo lỗi, nên phải hỏi trước và sau khi vẽ.
        if (gl.getContext().isContextLost()) return undefined;
        const shot = model.current?.photo?.(gl, scene);
        return gl.getContext().isContextLost() ? undefined : shot;
      },
    }),
    [gl, scene],
  );
  useFrame(({ camera }, dt) => model.current?.update(latest.current, camera, Math.min(dt, 0.1)));
  return null;
}

/** Máy không mở được thêm WebGL thì chỉ mất hình: luật và dòng gợi ý vẫn đủ để chơi. */
class SceneBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override render() {
    return this.state.failed ? (
      <p className="mini-scene-missing">{t('minigame.sceneMissing')}</p>
    ) : (
      this.props.children
    );
  }
}

/** Bảng chữ bên cạnh đã nói đủ tình hình, nên cảnh 3D ẩn với trình đọc màn hình. */
export function MiniScene<Frame>(props: Props<Frame>) {
  return (
    <div className="minigame-scene" aria-hidden="true">
      <SceneBoundary>
        <Canvas
          flat
          dpr={[1, 1.5]}
          camera={{ near: 0.1, far: 220, fov: 50 }}
          gl={{ antialias: true }}
        >
          <Stage {...props} />
        </Canvas>
      </SceneBoundary>
    </div>
  );
}
