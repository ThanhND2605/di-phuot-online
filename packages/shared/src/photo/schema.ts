import { z } from 'zod';
export interface PhotoPose {
  id: string;
  stance: 'mounted' | 'standing';
}
export interface PhotoFilter {
  id: string;
  css: string;
}
export interface PhotoFrame {
  id: string;
  style: 'none' | 'polaroid' | 'postcard' | 'stamp';
  paper: string;
  ink: string;
}
export interface PhotoOptions {
  poses: PhotoPose[];
  filters: PhotoFilter[];
  frames: PhotoFrame[];
}
// Typed placeholders: every parse stays red until the validation contract is implemented.
export const PhotoPoseSchema = z.custom<PhotoPose>().transform((): PhotoPose => {
  throw new Error('not implemented');
});
export const PhotoFilterSchema = z.custom<PhotoFilter>().transform((): PhotoFilter => {
  throw new Error('not implemented');
});
export const PhotoFrameSchema = z.custom<PhotoFrame>().transform((): PhotoFrame => {
  throw new Error('not implemented');
});
export const PhotoOptionsSchema = z.custom<PhotoOptions>().transform((): PhotoOptions => {
  throw new Error('not implemented');
});
export function parsePhotoOptions(raw: unknown): PhotoOptions {
  void raw;
  throw new Error('not implemented');
}
