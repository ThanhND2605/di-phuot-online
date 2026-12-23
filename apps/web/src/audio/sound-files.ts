import cicada from './files/cicada.mp3?url';
import river from './files/river.mp3?url';
import cricket from './files/cricket.mp3?url';
import rooster from './files/rooster.mp3?url';
import khen from './files/khen.mp3?url';
import crash from './files/crash.mp3?url';
import refuel from './files/refuel.mp3?url';
import stamp from './files/stamp.mp3?url';
import quest from './files/quest.mp3?url';
import photo from './files/photo.mp3?url';
import horn from './files/horn.mp3?url';

export const soundFiles = {
  cicada,
  river,
  cricket,
  rooster,
  khen,
  crash,
  refuel,
  stamp,
  quest,
  photo,
  horn,
};
export type SoundFile = keyof typeof soundFiles;
