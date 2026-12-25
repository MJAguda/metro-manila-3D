// How Mandaluyong looks. Only this city uses this file: edit it, then reload the page (no rebuild needed).
import landmarks from './landmarks.js';

export default {
  // wall colours by building type, for example  walls: { HOUSE: ['#fbf6ea', '#f1dfbe'], SHOP: ['#ffffff'] },
  walls: {},
  // metal roof colours, for example  roofs: ['#b86a4e', '#6d9478'],
  roofs: null,
  // opening view, for example  start: { from: [121.040, 14.570, 400], look: [121.045, 14.580] },  (longitude, latitude, metres up)
  start: null,
  // add your own 3D objects. tools has THREE, scene, place and landmark; place(lon, lat) gives the point on the ground, in metres
  extras(tools) { landmarks(tools); },
};
