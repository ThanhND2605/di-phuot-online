import { useEffect, useImperativeHandle, useRef, type RefObject } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import type { Camera, Group, Scene, WebGLRenderer } from 'three';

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
  useImperativeHandle(handle, () => ({ snapshot: () => model.current?.photo?.(gl, scene) }), [
    gl,
    scene,
  ]);
  useFrame(({ camera }, dt) => model.current?.update(latest.current, camera, Math.min(dt, 0.1)));
  return null;
}

/** Bảng chữ bên cạnh đã nói đủ tình hình, nên cảnh 3D ẩn với trình đọc màn hình. */
export function MiniScene<Frame>(props: Props<Frame>) {
  return (
    <div className="minigame-scene" aria-hidden="true">
      <Canvas dpr={[1, 1.5]} camera={{ near: 0.1, far: 220, fov: 50 }} gl={{ antialias: true }}>
        <Stage {...props} />
      </Canvas>
    </div>
  );
}
