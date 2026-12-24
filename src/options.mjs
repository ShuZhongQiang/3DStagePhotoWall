export const defaults = {
  theme: 'darkroom',
  // Stage atmosphere. 'darkroom' is the cinematic photo-ring look, 'gallery' is the
  // quiet white-box exhibition that keeps the earlier minimal direction.
  look: 'darkroom',
  // Hero placement. 'stage' stands the portrait on the stage floor (full body),
  // 'front' floats it in the foreground so half-body photos work as well.
  heroMode: 'stage',
  speed: 1,
  tilt: 1,
  rows: 3,
  scale: 1,
  offset: 0,
  glow: 1,
  duration: 15,
  clock: false,
  eco: true,
  cycle: true,
  loop: true,
  night: false,
  volume: 0.7,
  start: 0,
}

export const LOOKS = ['darkroom', 'gallery']
export const HERO_MODES = ['stage', 'front']
