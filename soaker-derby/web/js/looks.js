// How each booth looks. The pictures are in web/photo; this says where things are in them.

/** The dark slots in the track that the racers' posts ride in, front to back, in rows of the photograph (0 to 756). */
const SLOTS = [347.9, 328.3, 311.2, 295, 280.8, 266.7];

/**
 * bulb: colour of the sign's lights. strings: the lamps on strings are where the first photograph had them.
 * target: whose bullseye. glow: moving light from below. storm: lightning. float: how fast spray falls (default: like the water).
 * air: [how many, rain | ember | bubble | dust, colour, drift x, drift y, size].
 */
export const LOOK = {
  derby: { slots: SLOTS, strings: true },
  fair: { slots: SLOTS, air: [14, 'dust', '#ffe9b8', 0.05, -0.06, 0.03] },
  pond: { slots: SLOTS, air: [14, 'dust', '#ffffff', 0.12, 0.05, 0.035] },
  pier: { slots: SLOTS, target: 'pier', storm: true, air: [110, 'rain', '#d9ecff', -0.5, -9, 0.028] },
  haunt: { slots: SLOTS, target: 'haunt', bulb: '#b8ffb0', air: [18, 'ember', '#a6ff6a', 0.12, 0.1, 0.05] },
  orbit: { slots: SLOTS, target: 'orbit', bulb: '#dfeeff', air: [18, 'dust', '#cfe8ff', 0.06, 0.03, 0.025] },
  volcano: { slots: SLOTS, target: 'volcano', bulb: '#ffb27a', glow: '#ff5a14', air: [60, 'ember', '#ff9a3a', 0.3, 0.9, 0.06] },
  void: { slots: SLOTS, target: 'void', bulb: '#e0c8ff', air: [30, 'ember', '#e0a8ff', 0.4, 0.05, 0.035] },
  reef: { slots: SLOTS, float: -1.4, air: [46, 'bubble', '#ffffff', 0.05, 0.6, 0.075] },
  mirror: { slots: SLOTS, bulb: '#ffd0ee', air: [18, 'ember', '#ffd27a', 0.1, -0.12, 0.035] },
  cans: { slots: SLOTS, air: [16, 'dust', '#fff2c4', 0.08, 0.03, 0.03] },
  cake: { slots: SLOTS, target: 'cake', bulb: '#ffd6ec', air: [26, 'ember', '#ffc4e4', 0.12, -0.14, 0.035] },
  gopher: { slots: SLOTS, air: [30, 'dust', '#e8c08a', 0.5, 0.03, 0.035] },
  bear: { slots: SLOTS, bulb: '#ffe2a8', air: [16, 'ember', '#d8ff7a', 0.14, 0.06, 0.045] },
  mill: { slots: SLOTS, air: [16, 'dust', '#ffffff', 0.2, -0.05, 0.035] },
  ice: { slots: SLOTS, target: 'ice', bulb: '#dff2ff', air: [70, 'dust', '#ffffff', 0.25, -0.45, 0.04] },
  jungle: { slots: SLOTS, bulb: '#e4ffb8', air: [18, 'ember', '#d2ff8a', 0.12, 0.08, 0.035] },
  pirate: { slots: SLOTS, target: 'pier', bulb: '#ffd9a0', air: [16, 'dust', '#ffe0b8', 0.3, 0.05, 0.03] },
  train: { slots: SLOTS, target: 'pier', bulb: '#ffe0a0', air: [22, 'ember', '#ffb45a', 0.3, 0.35, 0.03] },
  fiesta: { slots: SLOTS, air: [12, 'dust', '#fff4d8', 0.1, 0.05, 0.03] },
  pharaoh: { slots: SLOTS, target: 'grand', bulb: '#ffdc9a', air: [34, 'dust', '#ffdf9a', 0.35, -0.04, 0.025] },
  clock: { slots: SLOTS, target: 'clock', bulb: '#ffd08a', air: [20, 'ember', '#ffb860', 0.15, 0.25, 0.03] },
  neon: { slots: SLOTS, target: 'neon', bulb: '#c8f4ff', air: [18, 'ember', '#ff7ae0', 0.1, 0.12, 0.03] },
  ufo: { slots: SLOTS, target: 'ufo', bulb: '#d6ffb8', air: [22, 'ember', '#b8ff7a', 0.14, 0.12, 0.04] },
  grand: { slots: SLOTS, target: 'grand', air: [44, 'ember', '#ffd860', 0.08, -0.35, 0.045] },
};

/**
 * The racers, all drawn on 640 x 416 and riding a post. gait: run, waddle, swim, hover. num: where the number goes [x, y, size].
 * hat: the jockey's crown [x, y, tilt, scale]. coats: a real horse, so everyone gets their own colour of horse.
 * silk, cloth: how bright the jacket and the saddle cloth are in the picture. fore, hind, tail, head, post: where it bends.
 */
const HORSE = { gait: 'run', legs: true, num: [292, 205, 47], hat: [400, 62, -0.12] };
export const RACER = {
  thoroughbred: { ...HORSE, coats: true },
  horse: { ...HORSE }, bones: { ...HORSE }, astro: { ...HORSE, hat: [397, 40, -0.1, 1.15] }, unicorn: { ...HORSE }, gold: { ...HORSE }, dragon: { ...HORSE },
  cow: { ...HORSE }, candy: { ...HORSE }, hare: { ...HORSE }, moose: { ...HORSE }, ram: { ...HORSE }, bear: { ...HORSE }, tiger: { ...HORSE }, iron: { ...HORSE }, zebra: { ...HORSE }, camel: { ...HORSE }, brass: { ...HORSE }, cyber: { ...HORSE }, pig: { ...HORSE },
  shark: { ...HORSE, gait: 'swim', legs: false },
  duck: { ...HORSE, gait: 'waddle' }, seahorse: { ...HORSE, gait: 'swim', legs: false }, saucer: { ...HORSE, gait: 'hover', legs: false },
};

/** Hats from the prize booth: width on the jockey's head, in the racer's own pixels. */
export const HAT = { party: { w: 88 }, top: { w: 92 }, prop: { w: 84 }, crown: { w: 80 } };

export const COATS = [null, ['#c21d14', 1.25], ['#8f9296', 1.1], ['#2b2523', 1.5], ['#c98a45', 1.1], ['#ddd6cc', 0.75], ['#6d3517', 1.1], ['#4a2c1e', 1.35]]; // null keeps the bay of the photograph
