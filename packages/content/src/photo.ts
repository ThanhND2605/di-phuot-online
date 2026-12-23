import { parsePhotoOptions, PhotoFrameSchema } from '@phuot/shared';

export const photoOptions = parsePhotoOptions({
  poses: [
    { id: 'ngoi-xe', stance: 'mounted' },
    { id: 'vay-tay', stance: 'standing' },
    { id: 'chu-v', stance: 'standing' },
    { id: 'dang-tay', stance: 'standing' },
  ],
  filters: [
    { id: 'goc', css: 'none' },
    { id: 'nang-am', css: 'sepia(0.25) saturate(1.25) brightness(1.05)' },
    { id: 'phim-cu', css: 'sepia(0.45) contrast(0.9) brightness(1.08)' },
    { id: 'suong-som', css: 'saturate(0.7) brightness(1.12) contrast(0.85) hue-rotate(-10deg)' },
    { id: 'den-trang', css: 'grayscale(1) contrast(1.15)' },
  ],
  frames: [
    { id: 'khong-khung', style: 'none', paper: '#ffffff', ink: '#303a50' },
    { id: 'polaroid', style: 'polaroid', paper: '#fffaf0', ink: '#303a50' },
    { id: 'buu-thiep', style: 'postcard', paper: '#fff3d6', ink: '#c0504d' },
    { id: 'tem', style: 'stamp', paper: '#fff7df', ink: '#36c9bd' },
  ],
});

// Separate from the ordinary frame catalog: these are earned through quests.
export const keepsakeFrames = [
  { id: 'khung-hoang-hon', style: 'postcard', paper: '#ffd6b8', ink: '#a74768' },
  { id: 'khung-anh-cu', style: 'polaroid', paper: '#eee0b9', ink: '#71513b' },
].map((frame) => PhotoFrameSchema.parse(frame));
