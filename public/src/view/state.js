// What several parts of the map need to know and change. Everything else stays in the file it belongs to.
const state = {
  now: 'day', // the light: day, golden or night
  dull: 0, // 0 clear to 1 dark with rain, set by the rain
  raining: () => 0, // mm an hour where one looks
  moving: true, // traffic runs
  walk: false, // on foot
  frames: 0,
  shadowDirty: true, // something changed, draw the shadows again
};
export { state };
