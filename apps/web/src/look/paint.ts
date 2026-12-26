import type { CharacterColorId } from '@phuot/shared';

/** Fixed colours shared by people, bikes and their luggage. */
export const PAINT = {
  indigo: '#1F2B5B',
  ink: '#252B47',
  tire: '#20263F',
  rim: '#2D3452',
  cream: '#FFF6E3',
  paper: '#FFFAEF',
  saffron: '#FFC53D',
  pink: '#D8447A',
  red: '#D8402F',
  steel: '#7B849C',
  chrome: '#CDD3E0',
  skin: '#FFDCBE',
  blush: '#F9A9A0',
  bag: '#F2B83B',
  bagLid: '#FFCB57',
  bagDark: '#D0922A',
  mat: '#6DB49A',
  matDark: '#4E9079',
  wood: '#7A5B3A',
  mirror: '#BFE6F2',
  amber: '#FF9A3D',
  headlight: '#FFF3C9',
  tailLight: '#FF5140',
  hair: '#43323F',
  hairLight: '#5A4552',
} as const;

/** Shaded partner of every clothing colour, for hems, cuffs and seams. */
export const CLOTH_SHADE: Record<CharacterColorId, string> = {
  pink: '#CF5F88',
  peach: '#E0875E',
  lemon: '#DDA32C',
  mint: '#57A46C',
  teal: '#2C8F80',
  sky: '#5676B6',
  lavender: '#8268B8',
  coral: '#DE6A52',
};
